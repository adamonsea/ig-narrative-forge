# Manual source Gather

## Rule

Every normal manual Gather queues the requested scope, shows progress and times, and shares one 20-minute cooldown per feed. Automated work remains background and jittered. An individual-source request must not gather other sources.

## Paths checked in code

| Path | Result |
| --- | --- |
| Sources header | Whole-feed request uses `useManualGather`; shares the same cooldown as individual sources. |
| News source cards and drawer | Selected source queued; progress, last-gathered time, cooldown and next automatic time displayed. |
| Event source cards and drawer | Selected event source queued through the same feed cooldown; event results stay separate from story results. |
| Desk/setup first-Gather | Uses the same guarded whole-feed request rather than a live-wait automation call. |
| `request_manual_gather` / `request_manual_source_gather` | Feed management, availability and active source membership checked. Shared advisory lock protects first-request races; existing queued/running requests cannot be overwritten. |
| `get_gather_status` | Guarded; returns source scope and feed schedule, without claiming a failed run was successfully gathered. |
| Immediate manual worker | Claims persisted job and reads only stored source scope through `manualGatherTarget`. Caller cannot replace scope in the trigger. |
| Scheduled lost-trigger recovery | Same worker and source scope; manual jobs retain priority. Automatic jitter and scheduling unchanged. |
| Topic ingestion | Existing active-feed/source guards and `sourceIds` filtering retained. |
| Event reader | Existing source ownership and archive checks retained. |
| Older-story Gather | Explicit backfill tool, not normal Gather; unchanged. |
| Global/region admin source tools | Not a per-feed manual override; unchanged. |
| Legacy ContentManagement/SourceManager | No active importing route or page; unchanged. |
| Feed creation / channel setup | Existing automatic scheduling helpers retained; not an owner pressing normal Gather. |

## Evidence, 13 December 2026

- 22 focused tests passed: queue acceptance without waiting, scope, shared cooldown, expiry, progress, event outcome, safe refresh and the real open news drawer.
- Real shared source controls and cards exercised in an isolated browser fixture at 1280×1800 and 385×705. News and event requests queued exactly their selected source. Cooldown survived reload; other source buttons were disabled; no overflow or console/page errors.
- Live private test-feed source run returned 202 in 0.8 seconds and completed with 12 stored stories, all from the selected source. Whole-feed request was refused during its cooldown; unlinked source was refused. Automatic schedule unchanged.
- Test feed re-archived; its temporary articles and manual job removed. No customer feeds or reader data changed.
- Eight rollback SQL checks passed for owner/stranger access, source membership, persisted scope, shared cooldown and restricted internals. The migration deliberately rolls back all test fixture writes.
- Existing public-feed smoke checks 15/15 and tenant checks 24/24 passed.
- Build clean after final edits.

## Limits

The signed-in live workspace cannot be opened by the sandbox for this user-managed backend. News drawer behaviour was exercised in a component test; isolated browser drawer bundling was not available. A real event-source publisher download was not invoked; its queue button, worker target and outcomes were tested separately.

The linter flags the new owner-callable SECURITY DEFINER function. This access is deliberate, like the existing whole-feed request: guests cannot call it; owner and active-source membership are checked before writing. The internal enqueue/claim functions remain unavailable to signed-in users. The other 233 linter findings predate this change and were not altered.