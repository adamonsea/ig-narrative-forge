import { describe, expect, it } from "vitest";
import { aiOutcome, balanceAlert, DEEPSEEK_BALANCE, fallbackAlert, fallbackReason, gatewayCredits, jobName, parseDeepseekBalance, spendAlerts, testSpendLine, type SpendRow } from "../../supabase/functions/_shared/aiSpend";

const row = (day: string, job: string, credits: number, extra: Partial<SpendRow> = {}): SpendRow =>
  ({ day, job, provider: "gateway", model: "openai/gpt-6-astra", calls: 10, refused: 0, failed: 0, credits, usd: 0, ...extra });
const week = (job: string, perDay: number) => ["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16"].map((d) => row(d, job, perDay));
const DAY = "2026-12-17";

describe("daily AI spend check", () => {
  it("flags a job 50% or more above its 7-day average, and names the model", () => {
    const alerts = spendAlerts([...week("events_reading", 10), row(DAY, "events_reading", 15)], DAY, 31, 100000);
    expect(alerts.map((a) => a.key)).toEqual(["spike:Events reading"]);
    expect(alerts[0]!.title).toBe("Events reading spend is up 50%");
    expect(alerts[0]!.detail).toContain("openai/gpt-6-astra");
  });
  it("stays quiet below 50%, with too little history, or for tiny amounts", () => {
    expect(spendAlerts([...week("events_reading", 10), row(DAY, "events_reading", 14.9)], DAY, 31, 100000)).toEqual([]);
    expect(spendAlerts([row("2026-12-15", "events_reading", 1), row("2026-12-16", "events_reading", 1), row(DAY, "events_reading", 9)], DAY, 31, 100000)).toEqual([]);
    expect(spendAlerts([...week("tagging", 0.1), row(DAY, "tagging", 0.9)], DAY, 31, 100000)).toEqual([]);
  });
  it("warns when the month is heading over 80% of the 1,200 limit", () => {
    // 31 a day over a 31-day month = 961, just over 80% of 1,200 (960)
    const heading = spendAlerts([...week("slide-generation", 31), row(DAY, "slide-generation", 31)], DAY, 31);
    expect(heading.map((a) => a.key)).toEqual(["month"]);
    expect(heading[0]!.title).toBe("AI use is heading for 80% of the monthly limit");
    expect(spendAlerts([...week("slide-generation", 30), row(DAY, "slide-generation", 30)], DAY, 31)).toEqual([]);
  });
  it("notes a job whose calls are being refused, and by whom", () => {
    const alerts = spendAlerts([row(DAY, "slide-generation", 0, { provider: "deepseek", model: "deepseek-v4-flash", refused: 42 })], DAY, 31);
    expect(alerts).toEqual([expect.objectContaining({ key: "refused:Stories", title: "Stories: 42 AI calls refused" })]);
    expect(alerts[0]!.detail).toContain("DeepSeek");
  });
  it("judges jobs billed elsewhere (pictures) in dollars", () => {
    const pics = (d: string, usd: number) => row(d, "image_generation", 0, { provider: "openai", model: "", usd });
    const alerts = spendAlerts([...["2026-12-14", "2026-12-15", "2026-12-16"].map((d) => pics(d, 2)), pics(DAY, 4)], DAY, 31);
    expect(alerts.map((a) => a.key)).toEqual(["spike:Pictures"]);
    expect(alerts[0]!.detail).toContain("dollars");
  });
  it("groups jobs under plain names and prices gateway calls", () => {
    expect(jobName("events_reading")).toBe("Events reading");
    expect(jobName("slide-humanise")).toBe("Stories");
    expect(jobName("llm")).toBe("Other");
    expect(gatewayCredits("openai/gpt-6-astra", 829, 306)).toBeCloseTo(0.09436, 5);
    expect(gatewayCredits("deepseek-v4-flash", 100, 100)).toBeNull();
    expect(aiOutcome(402)).toBe("refused");
    expect(aiOutcome(500, "upstream error")).toBe("failed");
    expect(aiOutcome(200)).toBe("ok");
  });
});

describe("DeepSeek watch", () => {
  it("reads the dollar balance from DeepSeek's reply", () => {
    expect(parseDeepseekBalance({ is_available: true, balance_infos: [{ currency: "CNY", total_balance: "70.00" }, { currency: "USD", total_balance: "8.42" }] })).toBe(8.42);
    expect(parseDeepseekBalance({ balance_infos: [] })).toBeNull();
    expect(parseDeepseekBalance(null)).toBeNull();
  });
  it("warns below $10 and is urgent below $5, from one setting", () => {
    expect(DEEPSEEK_BALANCE).toEqual({ warnUsd: 10, urgentUsd: 5 });
    expect(balanceAlert(10)).toBeNull();
    expect(balanceAlert(null)).toBeNull();
    expect(balanceAlert(9.99)).toEqual(expect.objectContaining({ title: "DeepSeek balance is $9.99", urgent: false }));
    expect(balanceAlert(5)!.urgent).toBe(false);
    expect(balanceAlert(4.99)!.urgent).toBe(true);
    expect(balanceAlert(0)!.urgent).toBe(true);
    expect(balanceAlert(15, { warnUsd: 20, urgentUsd: 5 })!.urgent).toBe(false);
  });
  it("names why a call left DeepSeek", () => {
    expect(fallbackReason(402, '{"error":{"message":"Insufficient Balance"}}')).toBe("insufficient_balance");
    expect(fallbackReason(429, "")).toBe("rate_limit");
    expect(fallbackReason(null, "TimeoutError: Signal timed out.")).toBe("timeout");
    expect(fallbackReason(500, "upstream")).toBe("error");
    expect(fallbackReason(null, "TypeError: error sending request")).toBe("error");
  });
  it("reports a day's fallbacks with count, jobs and reason; insufficient balance is urgent", () => {
    const rows = [
      { day: DAY, job: "slide-generation", reason: "insufficient_balance", calls: 40 },
      { day: DAY, job: "tagging", reason: "error", calls: 2 },
      { day: "2026-12-16", job: "slide-generation", reason: "timeout", calls: 9 },
    ];
    const alert = fallbackAlert(rows, DAY)!;
    expect(alert.title).toBe("42 calls fell back from DeepSeek to the Lovable gateway");
    expect(alert.detail).toBe("On 2026-12-17. Jobs: Stories 40, Sorting and tags 2. Reason: insufficient balance 40, error 2.");
    expect(alert.urgent).toBe(true);
    expect(fallbackAlert(rows, "2026-12-16")).toEqual(expect.objectContaining({ urgent: false, title: "9 calls fell back from DeepSeek to the Lovable gateway" }));
    expect(fallbackAlert(rows, "2026-12-15")).toBeNull();
  });
});

describe("test and replay runs", () => {
  it("are shown on their own line with their spend, and only for the day asked", () => {
    const rows = [{ day: "2026-12-19", calls: 4, credits: 0.2, usd: 0 }, { day: DAY, calls: 108, credits: 10.18, usd: 0.012 }];
    expect(testSpendLine(rows, DAY)).toBe("Tests and replays, not counted above: 108 calls, 10.2 credits and $0.01.");
    expect(testSpendLine(rows, "2026-12-18")).toBeNull();
    expect(testSpendLine([{ day: DAY, calls: 1, credits: 0, usd: 0 }], DAY)).toBe("Tests and replays, not counted above: 1 call.");
  });
  it("counts Firecrawl fetches for events sources and source finding as page fetching", () => {
    expect(jobName("events_fetch")).toBe("Page fetching");
    expect(jobName("source_discovery")).toBe("Page fetching");
  });
});
