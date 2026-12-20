# One shared model ladder for AI jobs

Goal: every AI job tries the cheapest model first and climbs only when its own output fails the job's checks. Rules are general. No feed or source is named anywhere.
Out of scope: billing, exempt handling, charge-before-writing, story writing, pictures, any owner-facing screen.
How we'll know it works: the daily spend view shows cost by job and rung, the 18 events and 29 pages replay with no worse results than Astra alone, and event AI cost drops from about 8.1 to about 3.5 to 5 credits a day.

## What is true today (checked in code and data)

- Writer: one fixed model (GPT-6 Astra) in `_shared/editorial/generate.ts`. Checks run after writing but only add review flags; nothing is retried.
- Reader: each of the 29 AI-read pages has a stored model (10 DeepSeek, 7 Gemini, 6 Terra, 3 Luna, 3 Astra), picked by a one-off side-by-side test against Astra. A cheaper reader climbs straight to Astra only on an error or an empty list.
- Per-call records (`api_usage`) hold job, model, outcome, credits and source. No rung, check result or kind.

## 1. The ladder (one setting, one runner)

New `_shared/modelLadder.ts`, the only place that knows about rungs:

```text
event_writing  : luna -> terra -> astra
events_reading : deepseek -> luna -> gemini -> terra -> astra
```

- One list per job plus one model register (id, route, settings, price). Adding or reordering a model is a one-line edit there. Feeds, sources and jobs are untouched.
- One runner: `runLadder({ job, kinds, attempt, check })`. It picks the starting rung, calls the job's own `attempt(model)`, runs the job's `check(output)`, and climbs one rung on a fail. The top rung's output is accepted and flagged if it still fails.
- Jobs pass in their attempt and check functions. The runner knows nothing about events, feeds or pages, so other jobs (stories, sorting) can join later without changes.
- Gemini stays in the reader list because 7 pages match on it today. It is one line to remove.

## 2. Checks per job

Writer (per description, all in code, no extra AI call):

| Check | Exists today |
|---|---|
| Exactly 2 sentences, 35 to 70 words, per language | Yes (flag only) |
| No reused run of source words | Yes (flag only) |
| No promo words, exclamation marks, questions, wrong "today" | Yes (flag only) |
| European Portuguese, not Brazilian | Yes (flag only) |
| Festival, age limit, ticket rules found in the source | Yes |
| Every required language present | Yes |
| Other-language title present when the feed's profile has two or more languages and the source gives none | New |
| No added details: every number, date and capitalised name in the synopsis appears in the source | New |
| A name the source cut off ("...") is not carried into the copy | New |

Today these only flag for review. Under the ladder the same list decides pass or fail. Fact-gap flags the model cannot fix (no time, no price, no venue on the source) never cause a climb.

Reader (per page read):

| Check | Exists today |
|---|---|
| Valid structure | Yes |
| Every date is written on the page | Yes |
| Error or empty list | Yes (jumps to Astra) |
| Every title and venue is written on the page, on one line | New |
| Count plausible against the last good read (not under 60% or over 200%) | New |
| Share of events with a venue and a time no lower than the last good read | New |
| Events also in the last good read keep the same title, date, time and venue | New |

Honest limit: a venue copied from the wrong place on the page passes all of these on a first read. Only the top rung alongside catches it. So a new or edited page still gets one side-by-side read (as now), and the weekly sample covers the rest.

## 3. Kinds of item, and learning

Kinds are worked out from the item alone, in pure functions with tests:

- Writer: number of languages (one, two or more); needs an other-language title; source description length (very short under 40 words, normal, long); source cut off; part of a festival or season; source language differs from the writing language.
- Reader: page length (short, medium, at the 24,000-character cap); many venues (5 or more in the last good read); many events (over 30); dates written as runs or weekly lines; first read with no history.

Learning rule, one for every job:

- Each call records its kinds, rung and pass or fail.
- Over the last 28 days, if a rung failed a kind in at least half of 20 or more items, that kind starts one rung higher. An item with several kinds starts at the highest of them.
- Errors and refusals are recorded apart and never count as a check fail.
- To let a kind come back down, the weekly sample also tries the skipped rung on a few items of that kind.

How today's per-source reader choices fold in: the stored choice stops being a pick and becomes a memory of the rule's last result for that page, written only by the ladder. A page starts at the rung that last passed for it (or its kind's starting rung if higher), climbs when a check fails and remembers the new rung. Once a week it tries one rung lower; if that passes twice it stays there. The 29 stored values carry over as the opening memory, and the replay test confirms each one against the new checks. The "once a day" rule becomes general: any page whose starting rung is the top rung is read once a day.

## 4. Keeping it honest

- Weekly sample: accepted outputs from cheaper rungs are re-run on the top rung and compared, picked at random and spread across kinds and rungs. Capped at 20 descriptions and 5 pages a week. Sample output is never shown, saved to an event or charged to an owner.
- Cost of the sample: about 1.9 + 1.5 = 3.4 credits a week, roughly 0.5 a day.
- A sampled mismatch counts as a fail for that kind and rung, so the learning rule picks it up.
- Daily spend email gains two lines when triggered: escalation rate for a job at least 1.5 times its 7-day average (10 or more items), and the share accepted with a flag at the top rung doubling. Same once-a-day rule as now.

## 5. Recording

Each call adds: ladder job, rung, check result (pass, fail, error, sample), which checks failed, kinds, the item it was for, and whether it was an escalation. The daily spend function reports cost and calls by job, rung and model. The admin-only daily provider table is unchanged.

## 6. Errors

- A rung that errors, times out or is refused: move up one rung, recorded as an error.
- DeepSeek out of balance: that rung is skipped for the rest of the run; the existing urgent alert fires.
- Top rung fails to answer, writer: nothing saved, reservation released, retried on the next run as today.
- Top rung fails to answer, reader: the source shows the honest "ours, not the site's" message and never counts toward review. Stored events stand.
- A description that fails checks on every rung is saved once with its review flags. It is not rewritten until its facts change.

## 7. Billing (unchanged)

One charge per description, reserved before the first rung, settled once whatever rung wins. Exempt owners are metered and never charged. A non-exempt owner with no credits is refused before any model call.

## 8. Expected cost per day at today's volume

| | Now | With the ladder |
|---|---|---|
| Event writing (71 a day) | 6.4 | 1.5 to 3.0 |
| Event reading (29 pages) | 1.7 | 1.2 to 1.7 |
| Weekly sample | 0 | 0.5 |
| Other jobs | 2.4 | 2.4 |
| Total | 10.5 | 5.6 to 7.6 |

Basis: a description costs about 0.094 on Astra, 0.009 on Terra, 0.001 on Luna. In the last test Luna failed 3 to 5 of 18 and Terra 5 to 6. Two-language items are the main unknown: if most of them climb to Astra, writing lands near 3.0. The new "no added details" check is stricter than anything run before, so the replay will give the real figure before anything goes live.

## 9. How we'll test it

1. Unit tests: runner (start rung, climb, top-rung flag, errors), kinds, learning rule, sample picker, each new check, the two alert rules.
2. Writer replay: the same 18 events, preview mode, twice through the ladder against Astra alone. Pass: no more rule failures than Astra's own, facts identical, Mike's caption tests pass. Report the rung each event ended on.
3. Reader replay: each of the 29 pages fetched once, read by the ladder and by Astra. Pass: every page matches Astra exactly or ends on Astra.
4. Live: one normal events check, all 50 sources clean; one exempt description written without charge; one non-exempt account with no credits refused before a model call.
5. Feed smoke test, tenant separation, build.
6. If step 2 or 3 fails, stop and report. Nothing switches.

Replay cost: about 13 to 15 runtime credits (mostly the Astra reference reads).

## 10. Build credits

14 to 20 credits, in this order: runner and register (3 to 4), writer checks and wiring (3 to 4), reader checks and wiring (3 to 4), recording, learning and daily view (3 to 4), sample and alerts (2 to 4).

## Technical details

- New: `_shared/modelLadder.ts` (ladders, model register, `runLadder`, `startRung`, `pickSample`), `_shared/editorial/writerChecks.ts`, `scrape-whats-on/readerChecks.ts`, kinds in each job's own folder.
- Changed: `generate.ts` (`suggest` takes a model; ladder wraps it inside the existing reserve and settle), `textReader.ts` and `read.ts` (ladder replaces the single fallback; `compareReaders` kept for the first-read side-by-side), `readerChoice.ts` (rung order comes from the ladder), `aiSpend.ts` (new record fields, prices for every rung, two alert rules), `queue-alert-monitor` (weekly sample, alerts).
- Database, additive only: `api_usage` gains `rung`, `check_result`, `failed_checks`, `kinds`, `item_ref`, `escalated`; service-only `ai_ladder_stats(job, days)` for the learning rule; `ai_spend_daily` returns rung. `event_sources.reader_model` is reused as the remembered rung.
- AGENTS.md: one line replacing the per-source reader rule with the ladder rule.

## Decisions for Adam

1. Keep Gemini in the reader ladder (recommended, 7 pages match on it) or drop it to match your example?
2. Sample caps of 20 descriptions and 5 pages a week (about 0.5 credits a day), or a different size?

## Optional ideas (not in this build)

- Hold the ladder lists in a small admin-edited table so reordering needs no deploy.
- Put story writing and sorting on the same runner once this has run for two weeks.
