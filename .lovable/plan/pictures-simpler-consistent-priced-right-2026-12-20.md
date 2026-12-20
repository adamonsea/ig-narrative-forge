# Pictures: simpler, consistent, priced right

Goal: keep picture quality and style consistency (gpt-image-2 stays the main model), make owner choices simpler, price every picture at the 50% margin, and record every paid call.
Out of scope: story writing and the text model ladders, which stay switched off.
How we'll know: a feed's pictures follow its style card; no Autopilot picture is priced below cost; the daily spend email shows picture and prep-call cost by provider.

## What I confirmed (last 30 days, live data and code)

| Point | Finding |
|---|---|
| Autopilot tier | Always `gpt-image-2-low`, 1536x1024, from both the publish step and the catch-up job. |
| Real cost per Autopilot picture | Illustrative feeds (2 house reference covers attached): $0.035 average. Photographic: $0.0075. Icon: $0.006. |
| Autopilot price | 1 credit (2 cents). Fine without references (about 62% margin). With references it sells at a loss: cost 3.5 cents, price 2 cents. |
| Extra image calls | 43 repeat automatic draws on 28 stories, 24 of them within 15 minutes of the first. Plus 13 manual draws and 5 fallback draws on Replicate. |
| Source photos | Already used first when the switch is on: the story takes the source photo and no picture is drawn. Only 11 of the 770 drawn stories had a source photo at all, and none carried a credit. |
| Batch | Used twice in 30 days. It sends no reference images, so a batched illustrative picture loses the house look. |
| Smaller pictures | Already in place on the main feed card, pinned deck, swipe and review screens (sized to the slot, 2x cap). |
| Prep calls | 3 to 4 `gpt-5.4-mini` calls per picture on your OpenAI key, none recorded. |
| MidJourney | No use, ever. Stays off. |
| Animations | None in 30 days. |

## Things in the brief that need changing

1. **References on every style raise the cost about five times.** The two reference covers account for nearly all of the gap between 0.75 and 3.5 cents. Sending references for every feed would move photographic and icon feeds from 0.75 to about 3.5 cents (more with 3 images). The plan below sends references only when a card has them, tests smaller reference images to cut that cost, and prices pictures with references separately.
2. **Section 3 saves almost nothing.** The rule already exists. The limit is that sources rarely give a photo (11 in 770). Capturing more source photos is a different job with rights questions, so it is listed as a decision, not built.
3. **Section 4 is small and conflicts with two rules.** Pictures are only drawn once a story is live (your decision last week), so a batched picture means a live story with no picture for up to 24 hours. And batch cannot send references today. The most it could save is about $11 a month. I recommend parking it.
4. **Section 7 is mostly done.** What remains is a check of the placements not yet covered.
5. **High animation has no margin at all:** 50 credits is $1.00 against about $1.00 on Replicate. At the 50% margin it should be 100 credits.

## Build, in order

### 1. Style card per feed (9 to 13 credits)
- New card on Settings, Pictures: description, up to 3 reference images, an "avoid" line. Replaces the style dropdown. Added to /design first.
- Four starting looks shown as example pictures (illustrative, photographic, icon, satirical). Picking one fills the card; the owner can edit it.
- Preview: 3 pictures from the feed's own recent stories, shown before the card is saved. Charged as normal pictures; exempt as usual. Preview pictures are not attached to stories unless approved.
- Every picture for the feed reads the card. References go to the existing image route only when the card has them.
- Existing feeds: the current style becomes a filled card. The 7 illustrative feeds keep today's two house covers as references. Nothing looks different until an owner edits.
- Per-story style choice removed from the picture menu. "Skip picture" and "Regenerate" stay.
- Uploaded references: stored in the feed's own folder, checked for size and type, with one line confirming the owner has the right to use them.
- First step inside this section: test reference images at a smaller size (same 10 stories, side by side) to see whether cost falls without the look drifting. Result decides the price in section 5.

### 2. Two quality choices (2 to 3 credits)
- Standard (today's Quick, the Autopilot tier) and Premium (today's Best). The middle tier and the Quick and Creative names go.
- Satirical stays on its current model. MidJourney stays off.

### 3. Source photos (0 to 1 credit)
- No rule change. Add a test that pins the existing behaviour, and report the figures above.

### 4. Batch (parked, 0 credits)
- Not built unless you choose otherwise below. If chosen: 5 to 7 credits, and it needs the references problem solved first.

### 5. Prices at the 50% margin (3 to 5 credits)
- One rate card file holds provider cost per picture type, and every price is derived from it. A unit test fails if any price is under a 50% margin after Stripe's fee (fee taken from your Stripe account at build time, not assumed).
- Autopilot: 1 credit without references. With references, the price set by the section 1 test: 4 credits at today's cost, lower if smaller references hold up.
- Premium and Satirical re-checked the same way, with and without references.
- High animation: 50 to 100 credits. Fast animation (8 credits against 8 cents) already passes.
- Prices shown on the pricing page and Usage come from the same file.
- Charging rules, exempt handling and reserve-before-drawing stay as they are.

### 6. Record every paid call (6 to 9 credits)
- The picture prep calls merge into one call that returns tone, subject and place together, checked side by side on 20 stories before the switch. It is recorded with its cost. A ladder entry is defined for it and left off.
- Calls to OpenAI images, Replicate, KIE, fal, Nebius and Firecrawl are recorded with cost, feed and job. Some of these appear only in archived code; those are listed, not wired.
- The daily spend email and the provider table gain these rows.
- Repeat draws: find why 28 stories were drawn twice (most within 15 minutes) and close it, so one story costs one picture.

### 7. Smaller pictures (2 to 3 credits)
- Check every reader placement (feed, events, widgets, emails, story page, share images) and list which still load the original.
- Fix only the ones where the slot is small. Originals stay for large views and sharing.
- Before and after screenshots on a phone and a desktop.

## Technical details

- Card stored on the feed: description, avoid line, reference image paths, starting look. The existing style column stays for old readers of it and is derived from the starting look.
- References only via the existing edits route, loaded through `style-references.ts` with feed paths passed in; the illustration module takes the card as a parameter, no feed-specific code.
- Rate card: one shared file under `_shared`, re-exported to the app, replacing the price tables now in `billing.ts`, `story-illustrator` and `animate-illustration`.
- Prep call: one function in `prompt-helpers.ts` replacing three; recorded with `recordAiCall`; no model change.
- Database: additive columns only; references bucket with owner-only write rules.
- No change to the picture gate, single-flight claim, billing or exempt logic.

## Tests

- Preview flow on one private test feed.
- 10 Autopilot pictures with a card against today's, same stories, side by side.
- Rate card unit tests (every price at or above the margin).
- Merged prep call against the three separate calls on 20 stories.
- Repeat-draw test: two jobs for one story, one picture, one charge.
- Feed smoke, customer separation, build. Nothing published.

## Cost

- Build: 22 to 34 credits (see the meter for actuals).
- Test pictures: about 60 pictures on your OpenAI key, roughly $2.

## Decisions for Adam

1. **Autopilot with references:** charge 4 credits, or keep 1 credit and accept the loss on illustrative feeds, or wait for the smaller-reference test? I recommend waiting for the test.
2. **Batch:** park it (recommended), or build it for backlog only?
3. **High animation:** raise to 100 credits?
4. **Source photos:** leave as is (recommended), or scope a separate job to capture more of them?
