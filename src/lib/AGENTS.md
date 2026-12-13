- Maybe-undefined optional values go through `opt()`/`definedOnly()` (`src/lib/optionalProps.ts`); keeps strict types without changing runtime.
- Agency enquiries use the shared `agencyEnquiry` schema on client and server; `agencyEnquiry.functions.ts` saves through its server helper before notifying the existing verified owner-alert sender, so email failure never loses an enquiry. Admin reads use RLS, never the public submission handler.
- Agency enquiry recipients are scoped to the enquiry helper, not the platform-wide owner-alert setting, so changing the sales inbox never redirects operational alerts.
- Agency meeting hand-offs navigate in the current tab only after a successful save; retain a direct link so mobile booking needs no pop-up permission.
- Feed look: `branding_config.top_bar_color`/`feed_background_color` hold hex or "brand"; unset means the default look, so `feedSurfaceStyles()` returns no tokens and existing feeds stay untouched.
- Event editorial copy is generic (feed_editorial_profiles, event_copy, event_captions, event_field_edits): facts and captions by code in `_shared/editorial/caption.ts`+`rules.ts` (re-exported here), AI text only via `_shared/editorial/generate.ts` run through scrape-whats-on `editorial_copy` on approval; profile off = no change.
- Feed API (`/api/public/feed-api/v1/*`, `src/lib/feedApi/`) reads only via guarded `feed_api_events` (hashed token, same `topic_reader_events` as the feed); new resources reuse its envelope.

- Onboarding and Studio share `feedSetup/` for setup, source creation, Look saves and Add story; modules take a caller-scoped client and import no UI, so limits and behaviour cannot drift.
- Reader themes use `eventThemes.ts` with the public Featured-only RPC; wake at three published upcoming events, share events once, rank pinned then busiest next 14 days, and fill existing What's on slots, so tagging and ingestion stay independent.
- Theme card look: `groupArt` (saved picture > owner category > name-matched category > plain card) and `feedSwatches` (feed colours only); pictures made/uploaded once via story-illustrator `groupArt`.
- News Gather feedback uses `gatherFeedback.ts` for scraper and nested automation results; uncertain completion refreshes sources without rerunning ingestion, so timeouts never cause duplicate attempts or false success.
- Adaptive news-summary bounds resolve only in shared `storyLength.ts`, passed as per-feed config by the writer; future publisher-owned content must opt into a separate policy, so external-summary limits never leak into owned content.

- Add-source checks call the existing guarded ingestion service through `sourceResilience.functions.ts`; `sourceBearer` attaches the existing session only on server-function calls, so the new path adds no auth bypass or credentials to client data.

- Voucher codes: one redeem path (`useRedeemCode` → redeem-voucher) for /redeem links and the "Have a code?" field; codes survive sign-up via `voucherRedeem.ts` pending storage; money-off codes go to Pricing and are counted only from the signed Stripe webhook (`_shared/voucherUse.ts`, once per checkout session).
- Manual Gather is queued only via guarded `request_manual_gather` (20-min cooldown per feed, server-enforced; `MANUAL_GATHER_COOLDOWN_MIN` mirrors it) and shown only via `get_gather_status` + `gatherView()` in `gatherState.ts`; `universal-topic-automation` `manual` claims and runs it in the background, scheduled sweeps pick up lost requests first and never move a feed's automatic schedule.
