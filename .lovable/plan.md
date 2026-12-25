# Credits at 100%: what happened and what to fix

Nothing was changed. All figures read today, 25 Dec, 09:10 UTC.

## What hit 100%

The alert is Curatr's own monthly credit meter on your owner account, not Lovable's and not the scraping account.

- Limit: 1,000 credits a calendar month. Used: 1,055.
- 75% on 22 Dec 06:18, 90% on 23 Dec 19:00, 100% on 24 Dec 22:44.
- Resets 1 Jan 00:00 UTC.
- Your account is marked exempt, so nothing paused. No picture, story or gather was refused.

## What is burning credits (1 to 25 Dec)

| Job | Credits | Count |
|---|---|---|
| Pictures made automatically | 505 | 382 |
| Event writing (counted since 18 Dec) | 344 | 344 |
| Pictures made by hand | 206 | 131 |
| Story writing | 0 | 858 stories |

Almost all of it is Eastbourne Briefing (50 to 114 a day); Original Gravity Dispatch adds 6 to 12.

## Daily rate

- 1 to 17 Dec: 25 credits a day.
- 18 to 24 Dec: 82 a day. Peaks: 111 (20 Dec), 114 (22 Dec), 102 (24 Dec).
- At 82 a day the month ends near 1,600.

Two things tripled the rate:
1. Event writing started counting 1 credit per event on 18 Dec: about 43 a day. Without it you would be at 711 (71%).
2. Since 20 Dec, 77 of 84 pictures used reference pictures and cost 3 credits instead of 1.

## What it costs in real money

The meter is far ahead of the real spend.

- Pictures (OpenAI GPT Image 2, low, plus GPT-5.4 mini for preparation): about $0.90 a day, $6.45 in the last 7 days.
- Story writing (DeepSeek v4 flash): 981 stories in 7 days, recorded as $0 in our records. DeepSeek's own bill was not read.
- Event reading and writing (Lovable gateway: GPT-6 Astra, GPT-6.1 Terra, GPT-6 Luna, Gemini 3.8 Flash): 3 to 5 Lovable credits a day since 21 Dec. It spiked to 51 on 20 Dec.
- Scraping (Firecrawl): 10 to 24 pages a day, about $0.10.

## The limits that could really stop work

| Limit | Used | Resets | Risk |
|---|---|---|---|
| Lovable AI limit (blocks at 1,200 a month, whole workspace) | 757, of which Curatr 743 | Monthly; exact reset day not confirmed | Low: at 4 a day it ends near 785 |
| Lovable workspace balance | 1,545 left | Plan credits renew 17 Jan | Low |
| Firecrawl account | 200,958 credits left | 16 Jan | None |
| Our own Firecrawl cap, 100 pages a day | Not counting properly | Midnight UTC | See gap 1 |

## Source health now

- 81 healthy, 21 quiet, 5 site problems, 2 ours to check. All 9 live feeds green.
- No AI call refused or failed in 7 days. No event source paused by our reader.
- The 2 "ours to check" are Brighton Source and Brighton and Hove News on Brighton List: quiet since a gather change on 21 Dec, cause not yet checked. Not related to credits.
- So the 100% alert had no effect on sources.

## Gaps found

1. Our Firecrawl daily cap and its 60% early warning only count the old page reader, last used 6 Dec. Event page reads and source repair reads are recorded with 0 units, so neither the cap nor the warning can see them.
2. The owner email says "You've used all your credits this month" even on an exempt account, where nothing stops.
3. The 1,000 monthly figure is not what pauses a paying owner. Pictures pause on an empty balance or the daily cap (100). The 100% email and the real stop are two different things.
4. Event writing counts as a credit, but the pricing rule on record is "credits only for pictures".
5. Alerts fire at 75, 90 and 100 only. Nothing says "at this rate you run out on the 26th".
6. Three days this week went over the 100-a-day cap that a paying owner would have. An exempt account hides that a customer with Eastbourne's settings would have had pictures paused.

## One recommendation

Do not raise any limit. Nothing real is near its limit. Fix the meter so it tells the truth, starting with one decision from you: should event writing cost a credit? Its real cost is about 2 Lovable credits a day for 40 to 60 events, and your pricing says credits are for pictures only. I recommend it stops counting. That alone brings this month back to 71%.

## Fix plan (in order, for your go)

1. Event writing and credits. Your decision first. If "no": stop counting it as credits, keep recording it per job for spend. Past rows stay as they are.
2. Honest alert wording. Exempt accounts get no "you've used all your credits" email; you get a plain owner note instead: used, limit, daily rate, nothing paused. For paying owners, the email states what actually happens next (pictures pause when the balance is empty) and when it resets.
3. Early warning by forecast. In the existing 15-minute alert job, once a day: "At this week's rate you reach the limit on the 26th", sent when the forecast date is inside the month. Same rule for the Lovable AI limit (already warned at 80%) and for each paying owner's balance.
4. Firecrawl counting. Record 1 unit for every page read, whatever job asked, so the daily cap and the 60% warning see all reads. Add a daily read of the Firecrawl account's real remaining credits to the same warning.
5. Ours-to-check labelling. First verify the news path: when our own limit stops a read (credits, daily cap, Firecrawl cap, gateway limit), the source must say "Ours to check: paused by our limit", never a site problem, and never count as a failed check. Events already do this. Fix only what the check shows is missing.
6. Throttling options, pick one or none:
   - A. Leave as is. Cheapest. Fine while only your exempt account is busy.
   - B. A per-feed daily picture limit in Autopilot settings, so a busy feed slows rather than stops. Best for paying owners.
   - C. Reference pictures only on the lead stories of the day. Cuts picture credits by about half, but changes the look, so it needs a side-by-side test first.
   I recommend B, later, when the first paying owner gets close. Not now.
7. Tests for each rule: forecast date, exempt wording, Firecrawl units, limit-paused source label.

## Not checked

- DeepSeek's balance and real bill.
- Whether enforcement is switched on globally for paying owners.
- The exact day the Lovable AI limit resets.
- Two other owners show "would have paused, trial over" in shadow records this week. Not looked into.
- Why the two Brighton sources went quiet after 21 Dec.

## Technical details

- Meter: `usage_events`, summed by `billing_owner_status` (`credit_limit` 1000 for Pro, `daily_cap` 100); alerts by `record_usage_alerts` and `checkUsageAlerts` in `_shared/allowance.ts`.
- Pause rule: `automation_pause_reason` checks `exempt`, `balance < 1` and `daily_cap`; it never reads `credit_limit`.
- Event writing: `EVENT_COPY_CREDITS = 1` in `_shared/editorial/generate.ts`.
- Firecrawl cap: `checkDailyBudget` in `firecrawl-scraper` and `checkCapacity` in `queue-alert-monitor` sum `api_usage.tokens_used`; `events_fetch` and `source_resilience` rows log 0.
- Lovable AI limit: `AI_MONTHLY_LIMIT_CREDITS = 1200` in `_shared/aiSpend.ts`, matching the workspace limit.
