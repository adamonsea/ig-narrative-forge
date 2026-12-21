"""Customer separation check: run with feed_smoke.py after every change.
Usage: python3 scripts/smoke/tenant_isolation.py
1. Static: every edge function declares its access (a shared guard from _shared/auth.ts, or an
   `// access: public|owner|sweep` line). A function with neither fails.
2. Live: functions that act on a feed refuse an anonymous caller and a forged service token when
   pointed at a real feed/source/story; public surfaces refuse private feeds; Eastbourne still serves.
The two-owner SQL half lives in scripts/tests/tenant_isolation.sql (run with the database tool).
Exits 1 on any failure. Sends no emails, creates no accounts, changes no data (refused before work)."""
import base64, json, os, re, sys, urllib.request, urllib.error

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
FN_DIR = os.path.join(ROOT, "supabase", "functions")
SUPA = "https://fpoywkjgdapgjtdeooak.supabase.co"
GUARDS = re.compile(r"requireFeedCaller|requireTopicManager|requireSystemOrAdmin|isSystemCaller|isServiceRole|getUser\(|// access: (public|owner|sweep)")
results = []

def check(name, ok, detail=""):
    results.append(ok); print(("PASS " if ok else "FAIL ") + name + (f" — {detail}" if detail else ""))

def env_key():
    for line in open(os.path.join(ROOT, ".env")):
        if line.startswith("VITE_SUPABASE_PUBLISHABLE_KEY"):
            return line.split("=", 1)[1].strip().strip('"')
    raise SystemExit("no publishable key in .env")

def call(path, body=None, token=None, method="POST", headers=None):
    h = {"Content-Type": "application/json", "apikey": ANON, "Authorization": f"Bearer {token or ANON}"}
    h.update(headers or {})
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(f"{SUPA}/functions/v1/{path}", data=data, headers=h, method=method if data else "GET")
    try:
        with urllib.request.urlopen(req, timeout=40) as r:
            return r.status, r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")
    except Exception as e:
        return 0, str(e)

ANON = env_key()
# Unsigned token claiming service_role: must never pass.
FORGED = ".".join(base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip("=") for x in
                  ({"alg": "HS256", "typ": "JWT"}, {"role": "service_role", "iss": "supabase"})) + ".forged"

# 1. Static declaration sweep
missing = []
for d in sorted(os.listdir(FN_DIR)):
    p = os.path.join(FN_DIR, d, "index.ts")
    if d.startswith("_") or not os.path.isfile(p): continue
    if not GUARDS.search(open(p, encoding="utf-8").read()): missing.append(d)
check("every edge function declares system-only, owner check or public", not missing, ", ".join(missing))

# 2. Live refusals. Real ids (Eastbourne feed and a source/story of it) so an unguarded function would act.
FEED = "d224e606-1a4c-4713-8135-1d30e2d6d0c6"
SOURCE = "a3a7619f-f400-4343-8b51-1321f2c0751b"
targets = {
    "universal-scraper": {"feedUrl": "https://example.invalid", "sourceId": SOURCE, "region": "x"},
    "beautiful-soup-scraper": {"feedUrl": "https://example.invalid", "sourceId": SOURCE, "topicId": FEED},
    "screenshot-ai-scraper": {"feedUrl": "https://example.invalid", "sourceId": SOURCE, "region": "x"},
    "firecrawl-scraper": {"url": "https://example.invalid", "sourceId": SOURCE, "topicId": FEED},
    "multi-tenant-scraper": {"feedUrl": "https://example.invalid", "topicId": FEED, "sourceId": SOURCE, "articles": []},
    "manual-topic-scrape": {"topicId": FEED, "dryRun": True},
    "deactivate-sources": {"sourceIds": [SOURCE], "reason": "zztest"},
    "reactivate-sources": {"sourceIds": [SOURCE]},
    "clear-sentiment-keywords": {"topic_id": FEED},
    "reset-topic-swipes": {"topicId": FEED},
    "expire-stale-arrivals": {"topicId": FEED, "dryRun": True},
    "auto-recover-stuck-stories": {"topicId": FEED},
    "generate-daily-roundup": {"topic_id": FEED},
    "uk-parliament-collector": {"topicId": FEED},
    "topic-automation-monitor": {"topicIds": [FEED]},
    "auto-simplify-queue": {"topicId": FEED},
}
for fn, body in targets.items():
    s1, b1 = call(fn, body)
    s2, b2 = call(fn, body, token=FORGED)
    # A parked feature answers "parked" and does nothing, which is also safe.
    ok = all(s in (401, 403) or (s == 200 and "feature_parked" in b) for s, b in ((s1, b1), (s2, b2)))
    check(f"{fn} refuses anonymous and forged callers", ok, f"anon {s1}, forged {s2}")

# 3. Public surfaces: private feeds refused, public feed still served.
PRIVATE = "bead-based-cell-analysis"
s, _ = call(f"rss-feed/eastbourne", method="GET"); check("RSS serves Eastbourne", s == 200, str(s))
s, _ = call(f"rss-feed/{PRIVATE}", method="GET"); check("RSS refuses a private feed", s in (403, 404), str(s))
s, _ = call(f"mcp-feed/eastbourne", method="GET"); check("ChatGPT/Claude serves Eastbourne", s == 200, str(s))
s, _ = call(f"mcp-feed/{PRIVATE}", method="GET"); check("ChatGPT/Claude refuses a private feed", s in (401, 404), str(s))
s, body = call(f"topic-manifest?slug={PRIVATE}", method="GET")
check("manifest shows no private branding", s != 200 or "logo" not in body.lower(), str(s))

# Retired legacy reader must remain inaccessible through the public Data API.
req = urllib.request.Request(
    f"{SUPA}/rest/v1/rpc/get_topic_stories",
    data=json.dumps({"p_topic_slug": "eastbourne"}).encode(),
    headers={"Content-Type": "application/json", "apikey": ANON, "Authorization": f"Bearer {ANON}"},
    method="POST",
)
try:
    with urllib.request.urlopen(req, timeout=40) as response:
        status, body = response.status, response.read().decode()
except urllib.error.HTTPError as error:
    status, body = error.code, error.read().decode()
except Exception as error:
    status, body = 0, json.dumps({"code": "network_error"})
code = json.loads(body).get("code") if status != 200 else None
check("retired story reader refuses anonymous callers", status in (401, 403, 404) and code in ("42501", "PGRST202"), str(status))

# Desk health includes a review source id: neither health nor identity may leak anonymously.
req = urllib.request.Request(
    f"{SUPA}/rest/v1/rpc/get_feed_health",
    data=json.dumps({"p_topic_id": FEED}).encode(),
    headers={"Content-Type": "application/json", "apikey": ANON, "Authorization": f"Bearer {ANON}"},
    method="POST",
)
try:
    with urllib.request.urlopen(req, timeout=40) as response:
        status, body = response.status, response.read().decode()
except urllib.error.HTTPError as error:
    status, body = error.code, error.read().decode()
except Exception:
    status, body = 0, "network error"
check("Desk health and review source refuse anonymous callers", status in (401, 403) or (status == 200 and json.loads(body) == []), str(status))

# Social sweep lives in the app (server route): it must refuse a caller without the job secret, and a forged one.
def app_call(headers):
    req = urllib.request.Request("http://localhost:8080/api/public/social-sweep", data=b'{"action":"fixture","topicId":"%s","fixture":{}}' % FEED.encode(),
                                 headers={"Content-Type": "application/json", **headers}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=40) as r: return r.status
    except urllib.error.HTTPError as e: return e.code
    except Exception: return 0
s1, s2 = app_call({}), app_call({"x-sync-secret": "forged", "Authorization": f"Bearer {FORGED}"})
check("social sweep refuses callers without the job secret", s1 == 401 and s2 == 401, f"none {s1}, forged {s2}")
for fn in ("get_topic_social", "set_social_source_active"):
    req = urllib.request.Request(f"{SUPA}/rest/v1/rpc/{fn}", data=json.dumps({"p_topic_id": FEED} if fn == "get_topic_social" else {"p_source_id": SOURCE, "p_active": False}).encode(),
                                 headers={"Content-Type": "application/json", "apikey": ANON, "Authorization": f"Bearer {ANON}"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=40) as r: status = r.status
    except urllib.error.HTTPError as e: status = e.code
    except Exception: status = 0
    check(f"{fn} refuses anonymous callers", status in (401, 403), str(status))

print(f"\n{sum(results)}/{len(results)} passed")
sys.exit(0 if all(results) else 1)
