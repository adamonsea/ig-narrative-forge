"""Isolated worker fixtures and actual concurrent database claims. Never customer gathers.
Fixture throughput is NOT publisher/Firecrawl/full-ingestion throughput. Raw results go to /tmp.
"""
import concurrent.futures as futures
import json, os, statistics, threading, time, urllib.request, urllib.error, uuid
from pathlib import Path
URL=os.environ['SUPABASE_URL'].rstrip('/')
KEY=os.environ['SUPABASE_SERVICE_ROLE_KEY']
OUT=Path(os.environ.get('BENCHMARK_OUT','/tmp/gather-capacity.json'))
def call(path, body=None, method='POST', secret=True):
    headers={'Content-Type':'application/json'}
    if secret: headers.update({'Authorization':f'Bearer {KEY}','apikey':KEY})
    start=time.monotonic()
    req=urllib.request.Request(URL+path,data=json.dumps(body).encode() if body is not None else None,headers=headers,method=method)
    try:
        with urllib.request.urlopen(req,timeout=140) as response:
            text=response.read().decode()
            return {'status':response.status,'data':json.loads(text) if text else None,'client_ms':(time.monotonic()-start)*1000}
    except urllib.error.HTTPError as error: return {'status':error.code,'data':error.read().decode(),'client_ms':(time.monotonic()-start)*1000}
    except Exception as error: return {'status':0,'data':type(error).__name__,'client_ms':(time.monotonic()-start)*1000}
def worker(i): return call('/functions/v1/universal-scraper',{'benchmarkFixture':True,'kind':['rss','html','retry'][i%3],'seed':i})
def summary(rows,elapsed):
    good=[r for r in rows if r['status']==200 and isinstance(r['data'],dict) and r['data'].get('success')]
    timings=[r['data']['worker_wall_ms'] for r in good]
    return {'requests':len(rows),'successful':len(good),'elapsed_seconds':elapsed,'fixture_completions_per_minute':len(good)*60/elapsed,'worker_median_ms':statistics.median(timings) if timings else None,'worker_p90_ms':sorted(timings)[int(.9*(len(timings)-1))] if timings else None,'worker_max_ms':max(timings) if timings else None,'http_failures':{str(s):sum(r['status']==s for r in rows) for s in set(r['status'] for r in rows) if s!=200}}
def main():
    report={'fixture_only':True,'production_capacity_proven':False,'started_utc':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime())}
    report['anonymous_refusal']=call('/functions/v1/universal-scraper',{'benchmarkFixture':True,'kind':'rss','seed':0},secret=False)['status']
    start=time.monotonic()
    with futures.ThreadPoolExecutor(max_workers=10) as pool: sample=list(pool.map(worker,range(120)))
    report['sample']=summary(sample,time.monotonic()-start)
    start=time.monotonic()
    barrier=threading.Barrier(30)
    def burst(i):
        barrier.wait(timeout=10)
        return worker(i)
    with futures.ThreadPoolExecutor(max_workers=30) as pool: spike=list(pool.map(burst,range(1000,1030)))
    report['spike']=summary(spike,time.monotonic()-start)
    report['claim_rounds']=[]
    for _ in range(10):
        batch=str(uuid.uuid4()); dispatchers=[str(uuid.uuid4()),str(uuid.uuid4())]
        inserted=call('/rest/v1/gather_benchmark_jobs',[{'batch_id':batch} for _ in range(60)])
        try:
            if inserted['status'] not in (200,201): raise RuntimeError('fixture insert failed')
            def claim(dispatcher): return call('/rest/v1/rpc/claim_gather_benchmark',{'p_batch':batch,'p_dispatcher':dispatcher,'p_limit':30})
            with futures.ThreadPoolExecutor(max_workers=2) as pool: claims=list(pool.map(claim,dispatchers))
            if any(r['status']!=200 for r in claims): raise RuntimeError('claim request failed')
            ids=[[j['id'] for j in r['data']] for r in claims]
            again=claim(dispatchers[0])
            report['claim_rounds'].append({'claimed':[len(x) for x in ids],'duplicates':len(set(ids[0])&set(ids[1])),'unique':len(set(ids[0]+ids[1])),'reclaimed_active':len(again['data']) if again['status']==200 else -1})
        finally:
            removed=call(f'/rest/v1/gather_benchmark_jobs?batch_id=eq.{batch}',method='DELETE')
            if removed['status'] not in (200,204): raise RuntimeError('fixture cleanup failed')
    batch=str(uuid.uuid4())
    rows=[{'batch_id':batch,'available_at':'2020-01-01T00:00:00Z','status':'pending','lease_until':None,'attempts':0},
          {'batch_id':batch,'available_at':'2099-01-01T00:00:00Z','status':'pending','lease_until':None,'attempts':0},
          {'batch_id':batch,'available_at':'2020-01-01T00:00:00Z','status':'running','lease_until':'2020-01-01T00:00:00Z','attempts':1},
          {'batch_id':batch,'available_at':'2020-01-01T00:00:00Z','status':'running','lease_until':'2099-01-01T00:00:00Z','attempts':1}]
    try:
        assert call('/rest/v1/gather_benchmark_jobs',rows)['status']==201
        result=call('/rest/v1/rpc/claim_gather_benchmark',{'p_batch':batch,'p_dispatcher':str(uuid.uuid4()),'p_limit':30})
        assert result['status']==200 and len(result['data'])==2
        assert sorted(j['attempts'] for j in result['data'])==[1,2]
        report['lease_recovery_passed']=True
    finally:
        assert call(f'/rest/v1/gather_benchmark_jobs?batch_id=eq.{batch}',method='DELETE')['status']==204
    assert report['anonymous_refusal'] in (401,403)
    report['finished_utc']=time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime())
    report['raw_sample']=sample; report['raw_spike']=spike
    OUT.write_text(json.dumps(report,indent=2))
    print(json.dumps({k:v for k,v in report.items() if not k.startswith('raw_')},indent=2))
    if report['sample']['successful']!=120 or report['spike']['successful']!=30 or any(r['unique']!=60 or r['duplicates'] or r['reclaimed_active'] for r in report['claim_rounds']): raise SystemExit(1)

if __name__ == "__main__":
    main()
