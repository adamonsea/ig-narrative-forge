import { describe, expect, it } from "vitest";
import { pausedNow, pickAlert, usageEmail, type OwnerStatus } from "../../supabase/functions/_shared/usageEmail";
import { firecrawlUnits, firecrawlUsed, capacityWarnings } from "../../supabase/functions/_shared/capacityWarnings";

const pro: OwnerStatus = {
  is_pro: true, exempt: false, enforce: true, pause_free: false, balance: 250, trial_over: false,
  trial_ends_at: "2026-11-26T14:00:00Z", trial_stories: 0, month_stories: 900, month_credits: 750, today_credits: 5,
  daily_cap: 100, story_limit: 1500, credit_limit: 1000, reset_at: "2027-01-01T00:00:00Z",
};
const trial: OwnerStatus = { ...pro, is_pro: false, balance: 5, story_limit: 30, credit_limit: 20, daily_cap: 20, trial_stories: 23, month_credits: 15, trial_ends_at: "2027-01-01T10:00:00Z" };
const six = [75, 90, 100].flatMap((threshold) => (["credits", "stories"] as const).map((metric) => ({ metric, threshold })));

describe("usage emails", () => {
  it("an exempt owner gets none", () => expect(usageEmail({ ...pro, exempt: true }, six, false)).toBeNull());
  it("several levels crossed at once send one, the most serious", () => {
    expect(pickAlert(six)).toEqual({ metric: "stories", threshold: 100 });
    expect(usageEmail(trial, six, false)?.sent).toEqual({ metric: "stories", threshold: 100 });
  });
  it("a second email the same day is not sent", () => expect(usageEmail(pro, [{ metric: "credits", threshold: 90 }], true)).toBeNull());

  it("nothing pauses when billing is not enforced: says used, reset and that everything carries on", () => {
    const m = usageEmail({ ...pro, enforce: false, balance: 0, month_credits: 1000 }, [{ metric: "credits", threshold: 100 }], false)!;
    expect(m.subject).toBe("You've used all your credits this month");
    expect(m.lines).toEqual(["You've used 1,000 of 1,000 credits this month. The count starts again on 1 January.", "Nothing is paused. Everything carries on as normal."]);
  });
  it("will pause: says what pauses and when, and that the live feed stays up", () => {
    expect(usageEmail(pro, [{ metric: "credits", threshold: 75 }], false)!.lines[1])
      .toBe("Nothing is paused. You have 250 credits left; new pictures pause only when they run out. Stories keep arriving. Your live feed stays up.");
    expect(usageEmail(pro, [{ metric: "stories", threshold: 75 }], false)!.lines[1])
      .toBe("Nothing is paused. New stories pause at 1,500 and start again on 1 January. Your live feed stays up.");
  });
  it("paused now: an empty balance pauses pictures only", () => {
    const s = { ...pro, balance: 0 };
    expect(pausedNow(s)).toEqual({ all: false, stories: false, pictures: "balance" });
    expect(usageEmail(s, [{ metric: "credits", threshold: 100 }], false)!.lines[1]).toBe("New pictures are paused until you add credits. Stories keep arriving. Your live feed stays up.");
    expect(usageEmail({ ...pro, month_stories: 1500 }, [{ metric: "stories", threshold: 100 }], false)!.lines[1]).toBe("New stories are paused until 1 January. Your live feed stays up.");
  });
  it("a trial is worded as a trial allowance, never a monthly one", () => {
    const m = usageEmail(trial, [{ metric: "credits", threshold: 75 }], false)!;
    expect(m.subject).toBe("You've used 75% of your trial credits");
    expect(m.lines[0]).toBe("You've used 15 of the 20 credits in your trial.");
    expect(m.lines.join(" ")).not.toMatch(/month|live feed/);
    expect(m.lines[1]).toContain("Your trial ends at 30 stories or on 1 January");
    expect(usageEmail({ ...trial, trial_over: true, trial_stories: 30 }, [{ metric: "stories", threshold: 100 }], false)!.lines[1])
      .toBe("Your trial has ended. Gathering, new stories and new pictures are paused until you choose a plan.");
  });
  it("the monthly credit count alone pauses nothing", () => expect(pausedNow({ ...pro, month_credits: 5000 }).pictures).toBeNull());
});

describe("every paid page read is counted", () => {
  it("each job records Firecrawl's own units when the call worked, none when it failed", () => {
    expect(firecrawlUnits(200, 1)).toBe(1); // events_fetch, source_resilience, map
    expect(firecrawlUnits(200, 4)).toBe(4); // source_discovery search, 20 results
    expect(firecrawlUnits(403, 1)).toBe(0);
    expect(firecrawlUnits(null, 1)).toBe(0);
  });
  it("the cap and the warning share one sum across jobs", () => {
    const rows = [{ tokens_used: 1 }, { tokens_used: 1 }, { tokens_used: 4 }, { tokens_used: 0 }, { tokens_used: null }];
    expect(firecrawlUsed(rows)).toBe(6);
    const sixty = Array.from({ length: 60 }, () => ({ tokens_used: 1 }));
    expect(capacityWarnings({ firecrawlUsedToday: firecrawlUsed(sixty), activeSources: 50, blockedSources: 0, overdueFeedMinutes: [], oldestWaitingJobMinutes: {} }).map((w) => w.key)).toEqual(["firecrawl:warn"]);
  });
});
