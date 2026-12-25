// Existing scheduled ingestion adapter. Never imports UI and never bypasses publisher or tenant rules.
import { readSource, type SourceRead, type SourceItem, sameHost } from './sourceHeal.ts';
import { fetchPublicHtml, isPublicHttpUrl } from './safeUrl.ts';
import { BeautifulSoupParser } from './beautiful-soup-parser.ts';
import { stripFurnitureHtml } from './articleBody.ts';
import { robotsAllows } from './robotsPolicy.ts';
import { isLookout, lookoutPlace, outsideNetworkSection } from './lookout.ts';
import { parseNearbyPlaces } from './news-values.ts';
import { logApiUsage } from './allowance.ts';
import { FIRECRAWL_PAGE_USD } from './aiSpend.ts';
import { firecrawlUnits } from './capacityWarnings.ts';

export function readPage(html: string, url: string): {items:SourceItem[];links:string[]} {
  if(!html || /captcha|cf-chl-|Just a moment|Verify you are human/i.test(html.slice(0,10000))) return {items:[],links:[]};
  const p=new BeautifulSoupParser(html,url); const links=p.findArticleLinks().filter(u=>sameHost(u,url));
  const items:SourceItem[]=[];
  // Only an actual article can supply a full body. A listing is not reporting.
  const isArticle=p.find('article').length === 1 || /"@type"\s*:\s*"(?:NewsArticle|Article|BlogPosting)"|property=["']og:type["'][^>]*content=["']article["']|class=["'][^"']*(?:article-body|entry-content|post-body)/i.test(html);
  if(isArticle){ const content=new BeautifulSoupParser(stripFurnitureHtml(html),url).extractMainContent(); if(content.title)items.push({url,title:content.title,body:content.body,publishedAt:content.published_at??null}); }
  const titles = new Map<string, string>();
  const anchors = p.find('a[href]');
  anchors.each((index) => { const a = anchors.eq(index); try { const title = a.text().trim(); if (title.length > 8) titles.set(new URL(a.attr('href') ?? '', url).href, title); } catch { /* bad href */ } });
  for(const link of links){const title=titles.get(link);if(title&&!items.some(i=>i.url===link))items.push({url:link,title,body:'',publishedAt:null});}
  return {items,links};
}
export async function readKnownSource(url: string): Promise<SourceRead> {
  const robots = new Map<string, string | null>();
  return readSource(url, { page: readPage, read: async (u) => {
    const origin = new URL(u).origin;
    if (!robots.has(origin)) { try { robots.set(origin, await fetchPublicHtml(`${origin}/robots.txt`)); } catch { robots.set(origin, null); } }
    if (!robotsAllows(robots.get(origin) ?? null, u, 'curatrbot')) throw new Error('Publisher reading policy');
    return fetchPublicHtml(u);
  } });
}
/** Probe without persisting customer items. persist=true is reserved for the system health/gather adapters. */
export async function probeSource(service:any, topicId:string, url:string, options:{sourceId?:string;persist?:boolean;paid?:boolean}={}):Promise<SourceRead & {attemptId:string|null; repaired:boolean; firecrawlUsed:boolean}> {
  const {data:topic,error}=await service.from('topics').select('id,created_by,is_active,is_archived,topic_type,region,nearby_places,landmarks,organizations,postcodes').eq('id',topicId).single();
  if(error||!topic||!topic.is_active||topic.is_archived)throw new Error('Feed unavailable');
  if(!(await isPublicHttpUrl(url)))throw new Error('That address cannot be read');
  let source:any=null;
  if(options.sourceId){const {data}=await service.from('content_sources').select('*').eq('id',options.sourceId).single();source=data;if(!source||source.is_own)throw new Error('Source unavailable');}
  const {data:attemptId,error:claimErr}=await service.rpc('claim_source_heal',{p_topic_id:topicId,p_source_id:options.sourceId??null,p_url:url});
  if(claimErr)throw claimErr;
  if(!attemptId)throw new Error('Already checked today. Try again tomorrow.');
  const robots=new Map<string,string|null>();
  const allowed=async(u:string)=>{const o=new URL(u).origin;if(!robots.has(o)){try{robots.set(o,await fetchPublicHtml(o+'/robots.txt'));}catch{robots.set(o,null);}}return robotsAllows(robots.get(o)??null,u,'curatrbot');};
  const read=async(u:string)=>{if(!(await allowed(u)))throw new Error('Publisher reading policy');return fetchPublicHtml(u);};
  const accept=(item:SourceItem)=>!outsideNetworkSection(item.url,url) && (!source || !isLookout(source.scraping_config,url)||topic.topic_type!=='regional'||!!lookoutPlace(item.title,item.body,{region:topic.region,nearby:parseNearbyPlaces(topic.nearby_places).map(p=>p.name),landmarks:topic.landmarks??[],organizations:topic.organizations??[],postcodes:topic.postcodes??[]}));
  let firecrawlUsed=false;
  const firecrawl=options.paid===false?undefined:async(u:string)=>{
    if(!(await isPublicHttpUrl(u))||!(await allowed(u)))return null;
    const key=Deno.env.get('FIRECRAWL_API_KEY');if(!key)return null;
    const gateway=key.startsWith('lovc_');const lovable=Deno.env.get('LOVABLE_API_KEY');if(gateway&&!lovable)return null;
    const {data:reserved,error}=await service.rpc('reserve_source_heal_firecrawl',{p_attempt:attemptId});if(error||!reserved)return null;
    firecrawlUsed=true;
    const headers:Record<string,string>={'Content-Type':'application/json',Authorization:`Bearer ${gateway?lovable:key}`};if(gateway)headers['X-Connection-Api-Key']=key;
    const res=await fetch(`${gateway?'https://connector-gateway.lovable.dev/firecrawl/v2':'https://api.firecrawl.dev/v2'}/scrape`,{method:'POST',headers,signal:AbortSignal.timeout(30000),body:JSON.stringify({url:u,formats:['rawHtml'],onlyMainContent:false})});
    await logApiUsage(service,{service_name:'firecrawl',operation:'source_resilience',topic_id:topicId,user_id:topic.created_by,tokens_used:firecrawlUnits(res.status,1),cost_usd:FIRECRAWL_PAGE_USD,source_id:options.sourceId??null,outcome:res.ok?'ok':'failed'});
    if(!res.ok){console.warn('Source repair provider',res.status,(await res.text()).slice(0,300));return null;}const body=await res.json();return body?.data?.rawHtml??null;
  };
  try {
    const result=await readSource(url,{read,page:readPage,firecrawl,accept});let repaired=false;
    // A dry add-test and an actual repair are distinct. Never widen a configured publisher section.
    if(options.persist&&source&&result.outcome==='connected'&&result.items.filter(i=>i.body.split(/\s+/).length>=100).length>=3&&!result.events){
      const config={...(source.scraping_config??{}),resilience:{method:result.method,url:result.url,checked_at:new Date().toISOString()}};
      const {data:link}=await service.from('topic_sources').select('id,source_config').eq('topic_id',topicId).eq('source_id',source.id).maybeSingle();
      if(link){const {error}=await service.from('topic_sources').update({source_config:{...(link.source_config??{}),feed_url:result.url,resilience:config.resilience}}).eq('id',link.id).eq('is_active',true);if(error)throw error;}
      // Base settings change only for a source exclusive to this feed. Shared sources use overrides.
      const {count}=await service.from('topic_sources').select('id',{count:'exact',head:true}).eq('source_id',source.id).neq('topic_id',topicId);
      if(count===0&&source.topic_id===topicId){const {error}=await service.from('content_sources').update({feed_url:result.url,scraping_config:config,scraping_method:result.method,updated_at:new Date().toISOString()}).eq('id',source.id).eq('feed_url',source.feed_url);if(error)throw error;}
      const domain=new URL(url).hostname.replace(/^www\./,'');
      const {data:profile}=await service.from('scraper_domain_profiles').select('id,profile').eq('topic_id',topicId).eq('domain_key',domain).maybeSingle();
      const merged={...(profile?.profile??{}),resilience:config.resilience,scrapingStrategy:{...(profile?.profile?.scrapingStrategy??{}),preferred:result.method==='rss'?'rss':'html'}};
      const q=profile?service.from('scraper_domain_profiles').update({profile:merged,updated_at:new Date().toISOString()}).eq('id',profile.id):service.from('scraper_domain_profiles').insert({topic_id:topicId,domain_key:domain,profile:merged});const {error:pe}=await q;if(pe)throw pe;
      await service.from('source_status_audit').insert({source_id:source.id,old_status:true,new_status:true,change_reason:'source_self_healed',metadata:{topic_id:topicId,old_url:url,new_url:result.url,method:result.method,attempt_id:attemptId}});repaired=true;
    }
    const {error:done}=await service.from('source_heal_attempts').update({status:repaired?'repaired':result.outcome,method:result.method,found:result.items.length,tried:result.tried,rss_url:result.rssUrl,updated_at:new Date().toISOString()}).eq('id',attemptId);if(done)throw done;
    return {...result,attemptId,repaired,firecrawlUsed};
  }catch(e){await service.from('source_heal_attempts').update({status:'failed',updated_at:new Date().toISOString()}).eq('id',attemptId);throw e;}
}
