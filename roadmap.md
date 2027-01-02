## Social Desk placement and access (22 Dec)
- [x] Approved Bluesky posts and YouTube Shorts moved from Story pool to Live now; reported posts stay live until hidden.
- [x] Desktop/385px isolated cards: Approve moves to Live now, Remove works, no overflow; feed smoke 15/15, six regression tests passed. Signed-in Desk unavailable on the user-managed backend; existing preview trace 404 remains.
- [x] Unified Add source: one phone-safe drawer, automatic link/Bluesky-handle recognition, platform choice for ambiguous @handles and explicit choice for custom domains. Separate social add drawers removed; actual form checked at 1280/385/320px from page bottom.
- [x] Overview → Bluesky & YouTube: collapsed, searchable per-feed switch. Superadmin-only writes, service-only SQL, owner self-enablement blocked; rolled-back database test and server/UI tests passed. Eastbourne remains the only enabled feed.
- [ ] Signed-in live Desk and admin checks unavailable on user-managed Supabase; real phone keyboard behaviour not checked. Fixture page warnings: existing trace 404 and the example website’s favicon. Nothing published.

## Source back-off and paid reads (21 Dec)
- [x] Causes confirmed: Best Of Beer London's empty reading was treated as a failed one and sent to Astra daily; Sussex Bylines' fallback paid to read other regions' pages, and no paid read was remembered, so the same pages were read on every gather (also eastbourne.news: 414 reads for 26 stories).
- [x] Nothing found is quiet, not a failure (events reader; news runs whose pages are all held).
- [x] Back-off for quiet sources, news and events, one setting; any new item resets; owner Gather always reads; rhythm line in the Gather information tooltip.
- [x] Paid reads: once per page per feed, other feeds' paid text reused, impossible pages left out first. Replay: 992 kept stories in 14 days, none would be left out. Live: Best Of Beer one cheap read, no Astra; Eastbournelive 5 pages found, 5 held, 0 paid reads (3 per gather before).
- [ ] Not checked: the tooltip line signed in as an owner; a full day's spend after the change (see tomorrow's spend email).
- [x] Source value on the Sources page and super admin (kept, credits, Low value with Archive and Remove). Open: picture costs carry no source yet, so they are not in the figure.

## Premium sources: measuring only (21 Dec)
- [x] Paid reads now carry feed and source: AI page reading for news, Firecrawl for ticket shops, repairs and source finding. Test and replay runs marked as tests, left out of the daily spend check and shown on their own email line. 20 Dec's test runs marked.
- [x] 108 live sources classed from existing records, no probes: 69 Standard, 36 Premium, 3 Unreadable. List saved to Files.
- [x] "event_writing rung 1 = Astra, 108 calls": our replay's Astra-only arm (18 events, 6 runs, nothing saved). Not a bug.
- [ ] Adam: the dollar price of one Lovable credit on his plan, and DeepSeek's price per call, to turn credits into owner prices exactly.
- [ ] Not built (by design): charging, anything owners see, changes to reading.

## Super admin clean-up, trimmed (20 Dec)
- [x] Six areas at their own addresses (overview, customers, agencies, costs, growth, tools) with a one-line description each; old ?tab= links, /admin/ai-costs and the design compare links redirect. Existing panels moved only. Reference-size switch now only in Costs.
- [x] Stage B: queue manager screen, source cleanup, cartoon bench, experiments screen, waitlist (screens and all six functions; /waitlist/welcome opens home), design compare pages, eight uncalled repair functions and the retired-area switches removed. No calls to any of them in 7 days. Tables and Archive downloads kept.
- [x] Experiment tracking stopped; Subscribe menu shows version A (Inbox) for everyone.
- [ ] Signed-in super admin screens not browser-checked (no preview session). Not published.
- [ ] Later (Adam): live ladder switches; spend, DeepSeek and ladder views; admin-wide search; one merged health list; retire the old AI cost dashboard.

## Reversible picture references (20 Dec)
- [x] Live super admin switch in Spend, audited changes, size-aware prices (768px: Standard 3/Premium 20; full: 4/21).
- [x] Two real zztest previews passed, full then 768px, no redeployment between draws; story unchanged. 19 focused tests, feed 15/15, separation 25/25, live pricing desktop/390px checked. Nothing published.
- [ ] Signed-in super admin screen check: no preview session available; both directions checked in component tests, anonymous writes/audit reads refused. Build actual: see meter.

## Event writer: required extras and one-language feeds (20 Dec)
- [x] Required-extras check: a festival or season name, age limit or ticket rules the source states must appear, else the event is written again one rung up. Writer instructions name only the feed's own languages; a one-language feed's extra-facts line is kept to that language. Rule tests pass.
- [x] 18-event replay, two runs, ladder against Astra alone: stated extras carried in all 6 ladder runs that had one; kept with a rule failure 7 of 36 on the ladder, 12 of 36 on Astra alone; kept on Luna 19, Terra 8, Astra 9. Writer ladder on (`LADDER_LIVE.event_writing`); reader ladder off until 27 Dec.
- [x] Eastbourne's nine two-language lines re-written through the live ladder: English only, none left. Lisbon checked read-only on the live ladder (two events, both languages, festival and ticket rule carried). Feed 15/15, tenant 25/25. Not published.
- [ ] Adam to see: a festival the listing already holds is now kept by code; ticket notes show a capacity or limit rule when the source states one (English wording on two-language feeds, as before).

## OpenAI cheaper models (20 Dec)
- [x] Prices read from the gateway list. Writer tested read-only on the same 18 events, two runs: Astra failed 4 then 2 rules; best cheaper model (gpt-6-luna) 5 then 3, no English subtitles for Lisbon, a cut-off name carried over. No writer switch.
- [x] Reader tested on the 12 Astra sources, two runs each on the same page: 9 sources matched exactly both times and switched (3 to gpt-6-luna, 6 to gpt-6.1-terra); Towner, Visit Eastbourne and Lewes Depot stay on Astra. New sources must now match twice running. Live check of the 9: all read cleanly, 0.22 credits against about 2.9. Not published.
- [ ] Adam to confirm: gpt-6-luna and gpt-6.1-terra were not on his list (cheaper, current models from the same family).

## Events cost, round 3 (20 Dec)
- [x] 19 Dec GPT-6 Astra split from our records: event writing 6.39 credits (71 descriptions), events reading 5.79 (21 reads).
- [x] Writer test, read-only, 18 live events (8 Lisbon pt-PT/en, 10 Eastbourne), three rounds: neither DeepSeek nor Gemini passed (source wording reused, lengths missed, details added from outside the source). Writer stays on Astra; no code changed.
- [x] The 12 sources still on Astra get one scheduled full read per London day, later checks skipped even if the page changed; owner Gather still reads in full. Live: 12 of 12 skipped (5 had changed), no Astra call; a cheaper-reader source with a changed page re-read as before. 8 rule tests, feed 15/15, tenant 25/25. Not published.
- [ ] Adam to decide: next writer saving (see chat) and sharing one read between feeds that use the same page (Visit Lewes, Brighton Dome).

## Setup continuation (18 Dec)
- [x] Keep Open the Desk above the assembling preview from the start; cap waiting at 90 seconds; show plain failures; do not launch writing after a timed-out gather. Four regression tests, stalled-response phone/desktop browser checks, feed smoke 15/15. No feed data or billing changes. Website not published; live affected account continuation not checked.

## AI cost cut (18 Dec)
- [x] Reader model: Gemini and DeepSeek both re-tested read-only on 9 sources against GPT-6 Astra; neither matched (Gemini unstable counts and changed titles; DeepSeek wrong venues on Signature Brew, one-off count and time errors). Reader stays on Astra.
- [x] Events reading cost (18 Dec): reader chosen per source by a like-for-like test against Astra (10 DeepSeek, 7 Gemini, 12 stay Astra); The Rose Hill moved to its own event list; exempt feeds get event descriptions metered, not charged. Page trimming dropped: 3% saving and a venue changed on 2 sources. Actual: see meter. Not published.
- [ ] Adam to decide: DICE via its page data (15 more events, times added, re-keys 9 Lisbon events); weekly re-test of chosen readers.
- [x] Skip unchanged pages: scheduled checks skip the model when a text-read page is unchanged since that London day's full read. Live run: 50 checked, 0 errors, 26 of 30 text-read sources skipped, 4 re-read. Scheduled run paced (2 sources per 5s, refused calls retried) after the first fast run tripped the platform rate limit.
- [x] Event writing: charge reserved before the model call; Eastbourne (no credits to charge) no longer spends calls on copy that was thrown away. Live check: refused in 2.5s, no model call recorded.
- [x] Daily AI spend check in the 15-minute alert job, from our own api_usage records (job, provider, model, tokens, credits, refused). Live run OK, no alert for 17 Dec (no records yet).
- [ ] Decision for Adam: should billing-exempt feeds (Eastbourne) get event descriptions without a charge? Today they get none.
- [ ] Not recorded yet: extract-content-from-upload and animate-illustration direct gateway calls; router calls without a job name show as "Other".

## Human source health and review (14 Dec)
- [x] Empty event readings no longer count as broken; current read errors stay visible even with upcoming events. Desk Fix becomes Review and opens the affected loaded source panel; raw errors become plain language. Guarded health returns one exact target; wrong-feed ids open nothing. 28 focused rule/UI tests, real drawers at 1280/385/320, feed 15/15 and tenant 25/25 passed. Live health re-run: 63 healthy, 15 quiet, 7 site problems, 0 Curatr bugs; Discover Seaford healthy with 19 upcoming. Signed-in Desk click not browser-checked on the external backend. Backend deployed; frontend not published.

## Quiet event-source addition (14 Dec)
- [x] Readable zero-event pages can be named and saved; failed reads stay errors. Six UI tests, 28 reader tests, desktop/385px/320px real-panel fixtures, feed 15/15 and tenant 24/24 passed. Hidden Beach live preview found 17 events; source not saved. Signed-in page not checked: local preview has an unrelated loading error.

## Gather health review (14 Dec)
- [x] Diagnosis: no gather change stopped the four sources. Two BBC links on Eastbourne Briefing are switched off; the three Original Gravity sources arrived once, in their setup batch on 1 Dec. The health check took timing for cause.
- [x] BBC check: the main BBC source (bbc.co.uk/news, national lookout) is on and was read today. Nothing new from it since 1 Dec, which is normal for national stories filtered by place.
- [x] Health check: judges only sources switched on for live feeds, removes old verdicts, needs arrivals on 3+ days to count as a rhythm, and states timing, never cause. 15 rule tests; live re-run shows 0 "ours to check" and 7 site problems.
- [x] Retention, not deletion (Adam, 14 Dec): keep every archived feed and all records; zztest agency feed stays; shared sources are never deleted or deactivated for another feed. No deletion capability or data removal.
- [x] Archived gathering verified: live direct and scheduled entry points refused an archived feed; no archived-feed arrivals since the 7 Dec guard. Recent shared-source runs belonged to live feeds. Manual requests also reject archived/inactive feeds.
- [ ] Original Gravity three and GoNintendo: read-only per-item check of why they are quiet, if Adam wants it.

## Scaling to 1,000 feeds (13 Dec)
- [x] Step 0 baseline: 18 active feeds, 11 due on the same minute; 77 active sources, 76 with no recorded reading method; 93 older access rules without the fast sign-in wrapper.
- [x] Step 1 spread: next runs get up to 20% (max 30 min) random delay; existing feeds spread across the hour (largest cluster now 3).
- [x] Step 2 time limit: both sweeps start most overdue first, 3 feeds at a time, start nothing after 30s; the rest stay due.
- [x] Read 18:20 automation logs and live job row: completed in 0.140s, no feeds due, no reported errors. Idle path only; busy-run pacing remains unverified. No automated-scheduler logs available.
- [x] Link safety in older scrapers deployed to 16 services; private-address refusal checked live. Saved coverage tests and redirect-safety tests passed in the preceding step.
- [x] Isolated fixture proofs: 120/120 deployed-worker requests, synchronised 30/30 burst, ten concurrent claim rounds (600 unique jobs, zero duplicates), lease recovery/exclusions and anonymous refusal. No customer feeds or reader data touched. Fixture probe removed after testing.
- [ ] Gather queue: construction held. Claim safety proved; real downloading/provider/persistence throughput, CPU, 110s worker bound and sustained 50/min remain unproven. Fixture rates are not production rates; controlled public end-to-end fixture hosting/provider evidence is needed. See docs/gather-queue-throughput.md.
- [x] Early capacity warnings live in the 15-minute alert job: Firecrawl 60/85 of 100, blocked sources 10%/20%, feed 3h/6h overdue, oldest writing job 30/90 min; one email per warning level per day. Six rule tests; live run calm; anonymous 401. No paid Firecrawl plan (Adam).
- [x] End-to-end gather on private test feed (12 public sources): serial 12/12, median 4.4s, p90 10.2s, max 20.6s; first 12-at-once burst 3/12 hit worker resource limit; 96/96 at 3–12 afterwards. Test feed emptied and archived. See docs/gather-queue-throughput.md.
- [x] Manual Gather queued (Adam): answers in about 1s, runs in background, 20-min cooldown per feed with timer, last/next gather always shown, manual before automatic. Live test feed: done in 31s, 69 stories. Signed-in Sources visual not checked.
- [x] Individual-source Gather: news/event cards and drawers share queued requests and one feed cooldown; setup uses the same queue. 22 focused tests, isolated desktop/phone real-card checks, rollback owner/source guards, live private-source run (202 in 0.8s; 12 stories from selected source only), feed 15/15 and tenant 24/24. Test rows removed; automatic schedule unchanged. Signed-in live workspace unavailable; event download not exercised.
- [ ] Lost manual requests are picked up only by the 2-hourly sweep; faster pickup comes with the gather queue.
- [ ] Fix: reading method never recorded per source.
- [ ] AI bursts, policy sweep, caching/cost view, load rehearsal.

## Quiet Gather presentation (13 Dec)
- [x] Mobile Sources header: title above wrapping actions on phones, beside actions on wider screens. Real heading with isolated replies checked at 320/385/768/1280: no clipping/overflow, information tap and queued state passed; 21 Gather tests, feed 15/15, build OK. Signed-in owner page unavailable on the user-managed backend. Gathering rules unchanged.
- [x] Removed timing footers and header/setup lines; greyed Gather keeps the shared cooldown. Last/next/remaining times sit in the shared hover/tap/keyboard information control. 21 tests passed, real controls with isolated network replies checked at 1280/385 (queue scope, cooldown/reload, tap/Escape, no overflow or console errors), public feed 15/15, build OK. Signed-in live workspace not available; no gathering rules or services changed.

## Gather repair (13 Dec)
- [x] News Gather, Gather all and older-story errors use plain inline feedback; refresh never repeats ingestion; nested failures cannot claim success; stored zero stays zero.
- [x] Shared topic ingestion handler keeps the coordinator in a different existing worker pool from one-source processing; tenant, archive, source, age and publishing rules retained. Two fresh sources completed and reported seven stored articles.
- [x] Removed the premature 30-second normal-run failure; dry probes retain their short deadline. Argus now confirms completion after its articles are stored. Gather all now runs immediately, not only when its scheduled run is due.
- [x] Final deployed Gather all returned normally: nine sources confirmed completion, 18 stored articles, Hailsham news explicitly unconfirmed at the coordinator deadline. No gateway or CPU crash; no source settings changed. The all-sources-success assertion did not pass because Hailsham remained incomplete.
- [x] Twenty-five focused tests and 15/15 phone-width feed checks passed; tenant checks 24/24. Signed-in Sources visual check unavailable on this user-managed backend. Backend changes deployed; website not published.
- [ ] Hailsham news remains unconfirmed, not automatically retried. Changes to its long alternate-route retry chain need a separate go-ahead because they affect shared source-ingestion behaviour; this is not a successful all-source run.

## Quiet workspace stewardship (13 Dec)
- Estimate 15–25 credits for all four phases; actual: see meter.
- [x] Phase 1: feed-card links and controls separated; 44px targets and labels across Desk/drawer controls; routine saves now use quiet inline feedback.
- [x] Phase 2: plain inline errors with retries for feeds, Autopilot, slides, links and event sources; raw source/service details hidden; per-source label is Source Autopilot.
- [x] Phase 3: billing moved below feeds; card-shaped loading and one empty action; 24px drawer titles; picture deletion moved behind a menu with confirmation and inline retry.
- [x] Phase 4: reusable DataTable and FilterBar with current TanStack v9 features, sorting/search/clear/loading/empty tests, and examples on admin-only /design. No live list changed.
- Checks: 12 focused tests passed; full suite 310 passed with two unrelated older agency-dialog label failures; feed smoke 15/15; build OK; phone/desktop homepage no overflow or page errors, one existing resource 404. Signed-in workspace and /design visual checks unavailable on the user-managed backend. Not published.

## Homepage use cases and mobile composition (12 Dec)
- [x] Three commercial uses before live demos, five short examples, compact mobile scene/copy pairs and manual borderless reader carousel. Checked 1280/390, replay, reduced motion, swipe/selectors and unchanged demo links; all seven scene/copy sections fit 390×844, no sideways scroll or page errors. Build OK. Existing /cdn-cgi/trace 404 remains. Suite: 298 passed, two unrelated agency-dialog tests expect old labels; left outside this request. Actual: see meter. Not published.

## Security step 2a: cross-feed and paid publishing (10 Dec)
- Estimate 4–7 credits; actual 9.2 (meter).
- Done: story categories stay inside the caller's feed; stuck-item reset is admin/system except one owner's own story; story writer checks every id it is given.
- Waiting on Adam: paid publishing gate (7 public feeds have no paid plan; new feeds are created public for everyone).
- Waiting on a test account: signed-in "other owner refused" checks for the reset and writer fixes.

## Security: widget content escaping (10 Dec)
- Done. Estimate 3–5 credits; actual about 3. Service fix live; widget script change waits for a publish.

## Homepage archive section (10 Dec)
- [x] Archive blend section and scene added; alternating splits and exact distribution copy checked. Build OK; phone/desktop scrolling, pause/play, loop reset and reduced motion passed. No hero or feed changes. Existing local `/cdn-cgi/trace` 404 remains; not published.

## Legacy story-reader security (10 Dec)
- [x] Browser access revoked to the unused legacy reader; anonymous refusal verified, tenant isolation 24/24 and feed smoke 15/15 passed. Basic scanner no longer detects the finding. Deep scan already pending; no frontend publication. Signed-in Desk not checked.

## Feed branding optimisation (10 Dec)
- [x] Real compressed uploads and immutable URLs; six logos and four icons processed, three regression tests, feed smoke 15/15 and tenant isolation 23/23. Phone/desktop logo and repeat-visit URL checks passed. Owner upload click unavailable without sign-in; frontend not published. Cap: 6 credits.

## Shorter story pins (9 Dec)
- [x] Add one- and three-hour pins, keep the existing lengths, and allow changing a pin in the story drawer; 21 focused tests, feed smoke 15/15 and tenant separation 23/23. Signed-in drawer preview unavailable on the user-managed backend; drawer actions checked in interaction tests. Not published.

## Archived/deleted feed gather guard (7 Dec)
- [x] Every gather path guarded for archived/deleted feeds and inactive/orphaned sources; un-archive/re-add restores eligibility. 18 guard/repair tests and tenant_isolation 23/23 pass; 34 functions deployed; no publish. Live archived-feed call not verified (no signed-in backend session).

## Event title case (6 Dec)
- [x] One shared sentence-case rule for all-capital event titles at ingestion and existing-row read boundaries; reader/Desk/email/widget/API/calendar/social covered. 57 focused tests passed; isolation 23/23; smoke 14/15 (existing Lisbon picture gap); feed baseline passed; phone preview had no page errors. Frontend not published.

# Roadmap — Editorial profile / Lisboa List

## Super admin clean-up (Stage A, 4 Dec)
- [x] Verify retire list; one owner email setting + role checks; four admin tabs; archive; customer directory; agency feed Desk/Feed links; waitlist follow-up job stopped.
- [ ] Stage B (delete retired code): waits for Adam after two weeks with nothing missed.
- [ ] Attach Up There Everywhere staff (louise@, adam@) to their agency: later, not now.
- [ ] waitlist-email-preview and waitlist-digest answer callers without sign-in (can email Adam): lock in Stage B.

## Customer separation (3 Dec)
- [x] Credits: deductions system-only, positive amounts only.
- [x] Private feeds: RSS, ChatGPT/Claude without a key, share/crawler pages and install manifests need a public, active feed.
- [x] One shared check (`requireFeedCaller`) on ~40 functions naming a feed/source/story; forged-role checks replaced; clean-up jobs admin/system only; Desk recover button scoped to its feed.
- [x] Region fallback removed; Bbc national source untrusted (local sites mislabelled national kept trusted).
- [x] Gathers no longer overwrite saved article text; sources record who added them.
- [x] Found and closed: same-town owners could see/edit each other's sources and legacy articles/posts/visuals (region rule).
- [x] Tenant isolation check: SQL 18/18, live 23/23; feed smoke 14/15 (known Lisbon picture gap).
- [x] (3 Dec) Scheduled sweeps moved to the vault job secret and locked system/admin-only; public key now refused. Was: scheduled sweeps called with the public key (publish-ready-stories, daily-content-monitor, expire-stale-arrivals, cleanup-temp-uploads, sentiment-history-snapshot, roundups) stay open when no feed is named; move those crons to the job secret, then lock.
- [x] (3 Dec) ingest-chamber-events: cron token never matched the function's EVENTS_CRON_TOKEN; now uses the shared system check and job secret; one run imported 32 events.
- [ ] Owned content stream estimate parked until Adam returns to it.

## Story copy links and adaptive lengths
- [x] Add per-feed Adaptive minimum/maximum cards (2–12; defaults 2/5), atomic saves, shared writer targets and snippet cap; future owned-content policy separate. 39 tests, transactional defaults/validation/owner read-back/tenant isolation passed, isolated phone/desktop controls checked, smoke 14/15 (existing Lisbon picture gap); writer deployed, site not published.
- [ ] Adaptive signed-in Settings save and real new-summary read-back: blocked on unavailable sandbox owner session; no production stories created for testing.
- [x] Remove inline story links, preserve source attribution; 22 tests passed, phone text slide and source opening verified, feed smoke 14/15 (existing Lisbon picture gap); not published.
- [x] Check adaptive length controls: currently chooses 2, 3 or 5 slides; owner-set minimum/maximum would be an addition, not built.

- [x] Theme cards Phase 4: Featured groups wake at 3 published upcoming events, existing swipe cards ordered/de-duplicated in All/Events; Christmas Featured on Eastbourne. 57 tests and transactional public/RLS checks passed; desktop/phone, swipe/source, News-only and scrolling checked, first-card timings no worse. Lisbon unfeatured cards/order unchanged; widgets, tagging and arrivals untouched. Smoke 13/15, same two known source-credit/Lisbon-picture failures. Not published; stopped for review.

- [x] Theme suggestion tidy-up only: overlap merging, smaller-of-8-or-15% threshold, vague-tag exclusion; refreshed Eastbourne (10)/Lisbon (3) suggestions, decisions guarded. BBC Sussex local arrival confirmed; Argus fetch failed, Herald fetch retries unconfirmed. Smoke 13/15 with the same two known failures; signed-in Desk unavailable. Phase 4 waits for review.

- [x] Theme cards Phase 1: broad-source arrival gate (Lookout sources, whole-word matching, Bylines sections, Eastbourne clean-up, discovery fix). Phase 2 waits for Adam's go-ahead.
- [x] Theme cards Phase 2 only: shared tagger in `_shared/taxonomy.ts`, `tags` on events and stories, new events tagged after each gather, upcoming events backfilled. Phase 3 waits for Adam.
- [x] Theme cards Phase 3 only: cluster suggestions after each gather, one-line Feature/Dismiss in the Event pool, on/off list in Settings > Events. Phase 4 waits for Adam.
- [x] Fix home-screen installs after in-app navigation: saved browser prompts are tied to the active manifest and invalidated when it changes; Curatr home → Eastbourne, direct-feed branding and all four icons verified, 50 tests passed, reader UI unchanged. Real Pixel installation still requires a post-publish retry.
- [x] Home-screen install Phase 4 only: fixed metric delivery and feed-ID resolution, one launch per device/feed, engaged-reader install totals, owner Readership stat and funnel; all seven metric types verified from preview, transactional dedupe/engagement/tenant checks passed, 197 tests and smoke 14/15 (existing Lisbon picture gap); signed-in visual check unavailable on user-managed Supabase.
- [x] Home-screen install Phase 3 only: word-boundary names, padded maskable icons, single card/session via shared hook, sign-up follow-on, iOS steps and pwa_shown; mobile flows checked (native prompt/email response simulated), regression tests passed; smoke 14/15 (existing Lisbon picture gap). Phase 4 not started.
- [x] Home-screen install Phase 1 only: one early capture store/hook, existing links/cards rewired, dismissal/appearance fixes; 24 focused tests, Android link checked with simulated prompt; no later phases.
- [x] Home-screen install Phase 2 only: same-origin manifests and install PNGs, server-rendered head tags, legacy/renamed-handle checks; 167 unit tests passed, both feed manifests/icons checked, smoke 14/15 (existing Lisbon picture gap); no Phases 3–4.
- [x] Lightweight cookie choices: balanced one-tap actions, inline Customise, existing regional tracking gates retained.
- [x] Phase 1 storage (profiles, event copy, captions, field locks, new event fields)
- [x] Caption assembler + fact conversions + lock merge (pure, tested)
- [x] Editorial profile fold in Feed Settings + Lisbon seed
- [x] Synopsis writer on approval (1 credit) + Desk drawer UI
- [x] Golden tests from Mike's two worked examples (needs his exact expected captions)
- [x] Add English subtitle (event_copy kind subtitle) + raw source tags (events.source_tags)
- [x] Gatherers fill source_tags verbatim
- [ ] Phase 3 Brighton bleed + category steering
- [ ] Phase 4 API
- [ ] Lisbon source reads Agenda LX English pages: headings arrive in English, not the official Portuguese title

- [x] Multi-day events: date range only in captions/synopsis/API; feed, cards, What's on, calendar links, widgets, ordering unchanged (confirm in report)
- [ ] Clean up old per-day duplicate copies of long-running Lisbon events (pre stable-key). Never delete rows readers or owners touched (impressions, clicks, edits, approvals); no deletion by time window; tests only via zztest_ visitor IDs.
- [ ] Phase 3: Brighton bleed + category steering — plan shown, waiting for Adam's go.
- [ ] Feed API: stories and pins resources (same envelope)

# Phase 0 — billing shadow mode
- [x] api_usage payer/feed columns, usage_events meter, billing_exempt (Adam), flags off
- [x] Pictures, animation, rewrite, suggestions, event copy metered; Pro 1,000 credits
- [x] Gate checks in schedulers, Desk pause line, Usage page, admin view, trial/Pro-only gates (asleep until enforcement)
- [ ] Free-feed private preview link (needs feed reads to accept a preview token)
- [ ] Custom domain and social automation gates (features don't exist yet)
- [ ] Decide Autopilot picture price once real measured costs are in
- [ ] Fresh free-account test with amd@lindoneast.com — not yet an account; waiting on Adam to sign up and confirm the email

## Future channels (not building yet)
Next up after Phase 0 and the reliability sprint: 1 and 2. Keep Curatr's core modular so these can plug in.

- [ ] 1. Calendar subscriptions — a feed's events as a subscribable iCal feed (Google/Apple), auto-updating.
- [ ] 2. WhatsApp and Telegram channels — daily/weekly digest broadcast.
- [ ] 3. AI answer engines — be the cited source in Google AI answers/Perplexity: structured story pages (schema.org NewsArticle/Event), clear source credit.
- [ ] 4. Venue screens — a full-screen, auto-rotating feed display for cafés, libraries, receptions.
- [ ] 5. Slack, Teams and Discord bots — post a feed into a channel (organisation "own channel" and niche communities).
- [ ] 6. Weekly print one-pager — auto-generated PDF of the week's top stories and events.

Parked: audio briefings (already parked).

## Reliability sprint
- [x] New feed saves its news sources (finder retries, typed website kept, smoke check)
- [ ] Pokémon Junior test feed still has no news sources — waiting on Adam to add them
- [ ] auto-illustrate-stories fails on a missing stories.summary column (seen in logs)
- [x] (4 Dec) Owned content MVP stage 1 built behind FEATURES.ownContent (plan: .lovable/plan/owned-content-mvp.md); tested on private feed zztest-own-mvp only. Not published.
- [ ] Adam: signed-in check of Own switch (Sources), Own cards and Publish/Summarise (Desk) on zztest-own-mvp, then publish.
- [x] (4 Dec) Desk Unpublish returns the story to the Story pool (guarded return_story_to_review); Delete still suppresses. Not published.
- [ ] Fix double picture drawing/charging when two picture jobs run on the same story at once (waiting on Adam's go-ahead)
- [x] Feed loading screen uses the feed's own logo size and type (correction)

## Studio MCP Phase 1 (approved 26 Nov)
- [x] /mcp Studio server with OAuth (Supabase), consent screen (quartered mark), Connected apps in Account settings
- [x] Tools list_feeds, get_account, get_feed_health; rate limit; usage_events 'mcp_studio'
- [x] requireAllowance(ctx) helper for Phase 2; grant version re-consent design
- [x] Check loading screen on screen (Eastbourne, Lisbon, embed, 0.4s delay); list what the next publish includes

## Studio MCP Phase 2
- [ ] Reproduce intermittent Claude Not Found: blocked on Adam repeating the live Claude call; logs lack the failed request, transport is stateless, no connections revoked
- [x] Events-led health uses events through feed_health
- [x] Shared setup + five level-2 tools; private drafts, existing caps/charges, write limits and logging
- [x] Private preview and Curatr-only Publish
- [x] Admin demo hand-over, one-time 7-day link and recipient limits
- [x] 83 tests, transactional owner/privacy/credit/hand-over checks and eight-tool manifest
- [ ] Signed-in preview and Claude end-to-end: blocked on owner republish/reconnect; session minting unavailable on user-managed Supabase
- [ ] Feed smoke picture check: 14/15, Lisbon has zero upcoming events with stored photos (31 upcoming events); no picture/settings changes made

## Writing settings simplification
- [x] Shared feed length: Brief (3), Standard (5), In-depth (7); retain extended and per-story overrides
- [x] Writing page: length + house style; existing audience, tone, format and examples in Advanced
- [x] Wire Autopilot, Add story and Desk; 98 tests passed, feed smoke 14/15 (existing Lisbon picture gap); not published
- [ ] Signed-in Writing save/read-back and live new-summary check: blocked on unavailable sandbox owner session; settings-save tests use a scoped mock, not a live account

## Later: owner sources
- [ ] Owner sources (claimed or verified): let a feed's own blog, press releases or original reporting run longer (In-depth/Extended) and carry its own closing call to action. Guide with nudges and where settings sit, not hard locks. Not building yet.

## Source resilience (approved 6 Dec)
- [x] Legacy widget featured selection targets Reporter without changing website code; News keeps its own identity/filter and Argus settings remain unchanged. Seven tests and isolation 23/23 pass; live Chamber widget renders, old combined selection features no News, Reporter-only request features real Reporter. Three current slots filled by newer Argus stories. Smoke 14/15 (known Lisbon picture gap); external duplicate-script warning unchanged. No frontend publish.
- [x] Stale RSS now falls through to later feeds and fresh page stories; quiet reads retained only as fallback. Both gatherers deployed; 31 tests, isolation 23/23 and typecheck pass; smoke 14/15 (known Lisbon picture gap). No frontend publish; no live source gather triggered.
- [x] Beer-source false failure: SIBA live gather succeeded with 50 items, zero fresh arrivals and no errors; 28 rule tests, tenant isolation 23/23, smoke 14/15 (existing Lisbon picture gap), Eastbourne/Lisbon IDs and order unchanged.
- [x] Source-credit smoke: actual closing-slide outbound URL verified.
- [x] Shared dry-run reading ladder, capped repair attempts and Firecrawl budget; feed-scoped source/domain memory.
- [x] Health/gather repair integration; no automatic shared-source deactivation.
- [x] Test-on-add, listings suggestion, can't-read alternatives in Sources; expectation copy (frontend unpublished).
- [x] Source help records and shows methods already tried, with RSS/link/manual alternatives still available; 26 focused tests, isolation 23/23, smoke 14/15 (existing Lisbon picture gap), feed baseline passed. Signed-in panel check unavailable; frontend unpublished.
- [x] Six-site dry runs; SIBA live repair/read-back; 22 rule tests, repair SQL isolation 5/5, smoke 14/15 (existing Lisbon picture gap), isolation 23/23, unchanged feed IDs/order.
- [ ] Signed-in Sources add/alternatives check: owner session unavailable on user-managed Supabase.
- [ ] BN1/Chamber deployed re-test after CPU optimisation: daily attempt cap holds further checks until tomorrow.
- [ ] Later: newsletter inbound (separate approval and DNS/service setup).

## Agency accounts (4 Dec)
- [x] Data, guarded credit RPCs, ledger, alerts, overheads; staff manager access; staff-created feeds auto-join.
- [x] Spend from included credits then allocation; pauses in gates and paid manual actions; Desk banner.
- [x] Per-feed subscription (£49 / 649 kr, quantity follows feeds), 1,000 included credits per paid period, packs from one config; hourly sweep (Stripe test mode).
- [x] Admin /admin/agencies (top-up, hold, attach, overheads, margin line) and /agency (buy, move, team, record, monthly export).
- [ ] Adam: signed-in check of /admin/agencies and /agency (no sandbox sign-in on this project).
- [ ] Card pack purchase end-to-end in Stripe test Checkout (Checkout page could not be driven from the sandbox).
- [ ] Later: self sign-up, auto top-up, volume discounts, VAT (accountant).
- Motion system Phase 1 (10 Dec): motion.ts, haptics.ts, docs/motion.md, reference BlendScene. Phases 2–5 (feed, workspace, shop window, clean-up) to follow.
- Security fixes (10 Dec): scheduled jobs system/admin only, public-address checks on server fetches, masked emails in logs, quiz/signup/widget/billing hardening. Reel exports now charge on start (no browser refunds).

## Scheduled job health (10 Dec)
- Estimate 3–6 credits; actual 7.3 (meter).
- Writing queue: was running every minute but skipping every story with no title as a "duplicate" (Pokémon Junior, since 30 Nov, 71 stories). Fixed; live.
- Hourly drip-feed scheduler refused 04:00–09:00, letting in since 10:00 with the shared key; checked by hand.
- Nightly clean-ups (03:15, 03:30) fixed; run by hand.
- Queue alert now points at this project with the shared key; live.
- Open: Pokémon Junior's source gives stories with no title (separate fix).

## Security step 2b: paid gate, design guide, redirects (10 Dec)
- Estimate 8–14 credits; actual: see meter.
- Paid gate built on the server, inert until billing is switched on (global switch or one test account). Covers publishing, sign-ups, RSS, widget, ChatGPT & Claude from every screen. Existing public feeds untouched. Live.
- Design guide: admin check now runs before the guide loads. Needs a publish.
- Article fetches re-check every redirect hop (max 5). Live.

## Scheduled call timeouts (10 Dec)
- Estimate 3–6 credits; actual: see meter.
- Cause: 13 scheduled calls had no wait set, so the database stopped waiting after 5 seconds (the work still finished). All now wait 60 seconds like the rest. Live.
- Real address-lookup failures: about 1 an hour, platform side; next run picks up.

- Stripe: own Curatr test account (Lindon East LLP) reconnected; Pro monthly/annual and 500-credit top-up recreated in test mode (10 Dec). Estimate 2–4, actual see meter.
- Stripe test prices switched to GBP: Pro £15/month, £150/year, top-up £8 (10 Dec). Estimate 1–2, actual see meter.
- Owner top-up sheet + Stripe webhook: one pack list, signed webhook, £ prices (10 Dec). Estimate 9–14, actual see meter.

- Motion Phase 4, homepage scenes: estimate 3–5 credits, actual: see meter.
- Scene colour match: estimate 1 credit, actual: see meter.
- Homepage scenes v2 (purple glass, +50%): estimate 1–2 credits, actual: see meter.
- Homepage scenes v3 (no frames, bigger, Play Mode fan, archive scene): estimate 1–2 credits, actual: see meter.
- Archive scene story version: estimate <1 credit, actual: see meter.
- Archive scene spinning reel (archive of years spins, one plucked into the feed): estimate 1–2 credits, actual: see meter.
- Homepage story scenes (Sources night, Filter reading line, Written print build, Editor Desk): estimate 1–2 credits, actual: see meter.
- Features page scenes visual pass to match homepage look: estimate 1 credit, actual: see meter.
- "From everywhere to everyone" story scene: estimate 1 credit, actual: see meter.

## Events and pinning story scenes (10 Dec)
- [x] Events after the archive on the homepage; pinning as its own Features chapter.
- [x] Checked 1280/390, tap and keyboard replay, reduced-motion finished frames, measured card order and no sideways scroll. Build OK; Archive re-checked. Fixed the existing Features reduced-motion hydration mismatch; no page errors. Intermittent preview resource 404 warnings remain (not reproduced by the network check). Not published. Actual: see meter.

## Agency enquiries (10 Dec)
- Estimate 4–7 credits; actual: see meter. Approved.
- [x] Pricing “Talk to us” modal, stored enquiries, owner notification and confirmed Cal.com booking link.
- [x] Admin enquiry list and validation/privacy tests: nine tests pass; anonymous direct reads/writes blocked (401), admin-only RLS, inherited grants removed.
- [x] Checked 1280/390, callback and meeting submission, keyboard/button close, meeting link and unchanged annual pricing; email delivery confirmed to the existing owner inbox, test rows removed. Build OK. Local /cdn-cgi/trace 404 remains; no page errors. Not published.
- [ ] Signed-in Admin → Agencies visual check waits on Adam: a session cannot be minted for this user-managed Supabase project.
- [x] Pixel booking hand-off: saved a phone-sized test enquiry, opened Cal.com in the same tab with available times, retained a direct fallback; desktop callback validation/close unchanged. Twelve tests pass; test enquiry removed. No page errors; existing location-check 404 remains. Not published.

## Quick story pin picker (10 Dec)
- [x] Two-tap card picker, existing-pin controls and 12h across drawer, SQL and Studio.
- [x] Isolated real-card browser checks at 1280/390: duration selection, change, Unpin, keyboard and no overflow; 33 tests and 15 feed smoke checks pass. SQL validator and owner guard confirmed; actual: see meter.
- [ ] Signed-in Desk end-to-end check waits on Adam; sandbox sessions unavailable for this external Supabase project.

## Security batch 1 (11 Dec)
- [x] Five reset attack paths covered by real-handler tests; system/admin and verified job-secret reset allowed. Deployed read-only system call succeeds.
- [x] Writing IDs resolved in their actual tables; existing/race-recovered stories guarded. Second-user refusals pass; 17 security regressions. Only these two handlers deployed; five stored critical entries cleared, warnings untouched.
- [x] Default suite 289/289, extra Vitest 5/5, Deno 234/234; isolated Bun 554 pass, one existing event-title assertion fails (unchanged). Feed smoke 15/15, isolation 24/24. Booking controls checked on phone; booking hand-off and pin picker tests pass. Build OK; no app publish.
- [ ] Signed-in live generation/writing/publishing/Live now/Sources and actual scheduled reset/newsletter delivery await an available owner session or observed legitimate run; no test accounts, emails or production resets created.
- Scene tap circles misaligned after mobile zoom (Editor, Publish): fixed; estimate <1 credit, actual: see meter.
- [x] Duplicate events (14 Dec): one card, every source credited; near matches checked on the Desk.

## Model ladder for AI jobs (20 Dec)
- Estimate 14–20 credits build, 13–15 replay; actual: see meter. Approved plan: .lovable/plan/one-shared-model-ladder-for-ai-jobs-2026-12-20.md.
- [x] Shared ladder, writer and reader checks, kinds, cost-aware learning rule, capped check reads, per-rung records, daily view and two alert rules. Rule tests pass; deployed with both ladders switched off (`LADDER_LIVE`).
- [x] Replay: writer 18 events twice (2 flagged vs Astra's 5; optional extras differ on 9 of 36 vs Astra's own 2 of 18); reader 29 pages (26 match Astra, 3 differ by one event on the reader they already use).
- [ ] Switching either ladder on waits on Adam: the replay did not meet "identical" in full, so nothing switched.

## Pictures: simpler, consistent, priced right (20 Dec)
- Estimate 22–34 credits build; actual: see meter. Approved plan: .lovable/plan/pictures-simpler-consistent-priced-right-2026-12-20.md. Batch parked; source photos unchanged (Adam).
- [x] Smaller-reference test: references at 768px hold the look and cut cost about a third (3.7 to 2.3 cents). Sheets in Files.
- [x] Style card per feed (Settings, Pictures) replaces the style dropdown and the per-story style; preview on three stories before use; existing feeds draw as before.
- [x] Two quality choices (Standard, Premium); middle tier draws as Standard. MidJourney off, never used.
- [x] One rate card: Standard 1 credit (3 with reference pictures), Premium 19 (20), Satirical 5, short animation 9, high animation 100 (hand-set).
- [x] Prep calls, pictures and animations recorded with model and cost; provider summary and daily email show them. Combined prep call tested on 20 stories and not adopted (it changed tone and place).
- [x] Smaller pictures in widget cards, the archive grid and two small lists; originals kept for the lead picture, story page and sharing.
- [ ] Signed-in check of Settings, Pictures and /design waits on Adam: no owner session is available in the sandbox.
- [ ] The payment fee in the rate card is a 4% allowance; confirm against real Stripe payouts (the stored key cannot read them).
- [ ] The widget's smaller card pictures reach existing embeds only after publishing.

## Gather fixes and customer sources list (20 Dec)
- [x] UKClimbing: story links with dates, underscores and numbers now count (rules in `_shared/articleLinks.ts`, tested); forum threads left out of site-map discovery. Real Gather: 15 found, 7 stored.
- [x] The Trek: pages were being requested in a compression the reader cannot open (zstd), so article text came back empty; now requested only in readable encodings, and unreadable bytes are refused. Real Gather: 10 found, 10 stored. Applies to every site, not just these two.
- [x] Super admin Overview: "Customer sources", collapsed by default, loads only when opened; feeds collapsed inside, sources to check listed first. Read-only guarded `admin_feed_sources`. Signed-out refused; 4 tests.
- [ ] Not checked: the list while signed in as super admin (no preview session). The second UKClimbing source (Adventure Travel Dispatch 2) was not gathered by hand. Not published.
- [ ] Adam to see: UKClimbing's "Deal of the month" page arrived as a story; one headline lost its apostrophe ("Nigeria s"); the "100%" source figure still counts empty runs.

## Credits fix (25 Dec)
- [x] Event writing costs no credits (all owners, agency feeds); an empty balance no longer stops it. Deployed.
- [x] 791 credits returned to the one charged owner (one ledger row, runs once); 10 stuck reservations released. 719 + 791 + 10 = 1,520.
- [x] Usage emails: none for exempt owners, one a day, wording from what really pauses. Rule tests pass.
- [x] Every paid page read records its units; the cap and the warning share one count.
- [ ] Not checked live: a real event written on a non-exempt feed after the change (next Lisbon gather), a real usage email, a counted page read (next gather).

## Three-question setup and private demo feeds (2 Jan)
- [x] Fast setup asks three questions (about, who it is for, what they read); each changes the feed. Preview plays back real source counts; admins can build a private demo that opens in Studio preview; the build ends with "Stories from x of y sources so far." Tests pass; actual: see meter. Not published; signed-in run with a real feed waits on Adam.
