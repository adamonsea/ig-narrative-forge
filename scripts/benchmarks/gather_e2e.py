"""End-to-end gather timing on the private test-only feed 'zztest gather benchmark'.
Real downloads, real parsing, real article storage. Never touches customer feeds.
Run: python3 scripts/benchmarks/gather_e2e.py  (needs SUPABASE_SERVICE_ROLE_KEY)"""
import json, os, time, statistics, concurrent.futures as cf, urllib.request, sys
BASE = "https://fpoywkjgdapgjtdeooak.supabase.co"
KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
H = {"Authorization": f"Bearer {KEY}", "apikey": KEY, "Content-Type": "application/json"}

def req(method, path, body=None, timeout=200):
    r = urllib.request.Request(BASE + path, method=method, headers=H, data=json.dumps(body).encode() if body is not None else None)
    t = time.time()
    try:
        with urllib.request.urlopen(r, timeout=timeout) as resp:
            return resp.status, json.loads(resp.read() or b"null"), time.time() - t
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:300], time.time() - t
    except Exception as e:
        return 0, str(e)[:300], time.time() - t

_, topics, _ = req("GET", "/rest/v1/topics?slug=eq.zztest-gather-benchmark&select=id")
TOPIC = topics[0]["id"]
_, srcs, _ = req("GET", f"/rest/v1/content_sources?topic_id=eq.{TOPIC}&select=id,source_name")

def one(src):
    code, body, secs = req("POST", "/functions/v1/universal-topic-scraper",
        {"topicId": TOPIC, "sourceIds": [src["id"]], "forceRescrape": True, "singleSourceMode": True, "maxSources": 1})
    stored = None
    if isinstance(body, dict):
        stored = body.get("summary", {}).get("totalArticlesStored", body.get("articlesStored"))
    return {"source": src["source_name"], "http": code, "secs": round(secs, 2), "stored": stored,
            "ok": code == 200 and isinstance(body, dict) and body.get("success") is not False,
            "note": None if isinstance(body, dict) else str(body)[:160]}

mode = sys.argv[1] if len(sys.argv) > 1 else "serial"
start = time.time()
if mode == "serial":
    rows = [one(s) for s in srcs]
else:
    with cf.ThreadPoolExecutor(len(srcs)) as ex:
        rows = list(ex.map(one, srcs))
wall = time.time() - start
secs = sorted(r["secs"] for r in rows)
out = {"mode": mode, "sources": len(rows), "wall_s": round(wall, 1), "ok": sum(r["ok"] for r in rows),
       "median_s": statistics.median(secs), "p90_s": secs[max(0, int(len(secs) * 0.9) - 1)], "max_s": secs[-1], "rows": rows}
print(json.dumps(out, indent=1))
json.dump(out, open(f"/tmp/gather-e2e-{mode}.json", "w"), indent=1)
