"""Own content MVP guard: snapshot or compare the first page of Eastbourne and Lisbon public feeds
(story ids, order and key fields from both feed calls) plus first-card timing.
Usage: python3 scripts/smoke/own_baseline.py capture|compare [base_url]   (default https://curatr.pro)
Read-only; zztest_ visitor for the timing run. Exits 1 when compare finds a difference."""
import asyncio, json, os, sys, time, urllib.request
from playwright.async_api import async_playwright

MODE = sys.argv[1] if len(sys.argv) > 1 else "compare"
BASE = sys.argv[2] if len(sys.argv) > 2 else "https://curatr.pro"
SUPA = "https://fpoywkjgdapgjtdeooak.supabase.co/rest/v1"
ANON = ("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZwb3l3a2pnZGFwZ2p0ZGVvb2FrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTU1MTUzNDksImV4cCI6MjA3MTA5MTM0OX0."
        "DHpoCA8Pn6YGy5JJBaRby937OikqvcB826H8gZXUtcI")
FEEDS = ["eastbourne", "whats-on-lisbon"]
OUT = os.path.join(os.path.dirname(__file__), "baselines", "own_mvp_" + ("local" if "localhost" in BASE else "live") + ".json")
KEYS = ["id", "story_id", "title", "headline", "slide_count", "cover_illustration_url", "published_at"]

def call(path, body=None):
    req = urllib.request.Request(f"{SUPA}/{path}", data=json.dumps(body).encode() if body is not None else None,
        headers={"apikey": ANON, "Authorization": f"Bearer {ANON}", "Content-Type": "application/json"},
        method="POST" if body is not None else "GET")
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read())

def rows(data):
    # One row per story (keywords RPC returns one row per slide): keep first-seen order.
    seen, out = set(), []
    for r in data or []:
        sid = r.get("story_id") or r.get("id")
        if sid in seen: continue
        seen.add(sid); out.append({k: r.get(k) for k in KEYS if k in r})
    return out

async def first_card_ms(p, slug):
    b = await p.chromium.launch(headless=True)
    c = await b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True)
    await c.add_init_script("localStorage.setItem('curatr_visitor_id','zztest_own_baseline')")
    pg = await c.new_page(); t = time.time()
    await pg.goto(f"{BASE}/@{slug}", wait_until="domcontentloaded")
    try:
        await pg.wait_for_function("document.querySelectorAll('article,[data-story-id]').length + [...document.querySelectorAll('button,a')].filter(e=>/Add to calendar/.test(e.textContent||e.getAttribute('aria-label')||'')).length > 0", timeout=20000)
        ms = int((time.time() - t) * 1000)
    except Exception:
        ms = None
    await b.close(); return ms

async def snapshot():
    snap = {}
    async with async_playwright() as p:
        for slug in FEEDS:
            topic = call(f"topics?slug=eq.{slug}&select=id")[0]["id"]
            snap[slug] = {
                "public_feed": rows(call("rpc/get_public_topic_feed", {"topic_slug_param": slug, "p_limit": 20, "p_offset": 0, "p_sort_by": "newest"})),
                "keywords_feed": rows(call("rpc/get_topic_stories_with_keywords", {"p_topic_id": topic, "p_limit": 20, "p_offset": 0})),
                "first_card_ms": await first_card_ms(p, slug),
            }
    return snap

def main():
    snap = asyncio.run(snapshot())
    if MODE == "capture":
        json.dump(snap, open(OUT, "w"), indent=1); print(f"Baseline saved: {OUT}")
        for s, v in snap.items(): print(f"  {s}: {len(v['public_feed'])}/{len(v['keywords_feed'])} stories, first card {v['first_card_ms']} ms")
        return
    base = json.load(open(OUT)); bad = 0
    for s in FEEDS:
        for k in ("public_feed", "keywords_feed"):
            bid = {(r.get("story_id") or r.get("id")): r for r in base[s][k]}
            nid = {(r.get("story_id") or r.get("id")): r for r in snap[s][k]}
            common_b = [i for i in bid if i in nid]; common_n = [i for i in nid if i in bid]
            new_ids = [i for i in nid if i not in bid]
            # Stories published after the baseline enter at the top and push the oldest off page 1; anything else is a real change.
            fresh = all((nid[i].get("published_at") or "") >= max([r.get("published_at") or "" for r in base[s][k]] or [""]) for i in new_ids)
            same = common_b == common_n and all(bid[i] == nid[i] for i in common_b) and fresh
            if not same: bad += 1
            print(("SAME " if same else "DIFF ") + f"{s} {k}: {len(common_b)} unchanged in order" + (f", {len(new_ids)} newly published since baseline" if new_ids else ""))
        b, n = base[s]["first_card_ms"], snap[s]["first_card_ms"]
        ok = n is not None and b is not None and n <= max(b * 1.5, b + 1500)
        if not ok: bad += 1
        print(("SAME " if ok else "DIFF ") + f"{s} first card: {n} ms (baseline {b} ms)")
    sys.exit(1 if bad else 0)

main()
