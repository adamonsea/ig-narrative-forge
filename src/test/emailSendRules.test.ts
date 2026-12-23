import { describe, expect, it } from "vitest";
import { chunk, emailAlertLines, emailFailureLog, NORMAL_EMAIL_SKIPS } from "@/lib/emailSendRules";

const feed = { id: "f1", name: "Eastbourne Briefing" };

describe("failed email sends are never silent", () => {
  it("a failed send produces an error log and an alert line", () => {
    const row = emailFailureLog(feed, "weekly", { success: false, error: "Failed to fetch stories: URI too long" });
    expect(row).toMatchObject({ level: "error", message: "Email send failed", context: { topic_id: "f1", feed: "Eastbourne Briefing", notification_type: "weekly" } });
    expect(emailAlertLines([row!])).toEqual(["Eastbourne Briefing, weekly email: Failed to fetch stories: URI too long"]);
  });

  it.each(NORMAL_EMAIL_SKIPS)("'%s' is normal: no log, no alert line", (reason) => {
    const row = emailFailureLog(feed, "weekly", { success: false, error: new Error(reason) });
    expect(row).toBeNull();
    expect(emailAlertLines(row ? [row] : [])).toEqual([]);
  });

  it("a send that reached someone, or had nobody to reach, is not a failure", () => {
    expect(emailFailureLog(feed, "daily", { success: true, emails_sent: 9, emails_failed: 1 })).toBeNull();
    expect(emailFailureLog(feed, "daily", { success: true, emails_sent: 0 })).toBeNull();
  });

  it("every send refused is a failure", () => {
    expect(emailFailureLog(feed, "daily", { success: true, emails_sent: 0, emails_failed: 4 })?.context.reason).toBe("All 4 sends were refused");
  });

  it("never carries an address", () => {
    const row = emailFailureLog(feed, "daily", { success: false, error: "reader@example.com: rejected" });
    expect(row!.context.reason).toBe("[address]: rejected");
    expect(emailAlertLines([row!])[0]).not.toContain("@");
  });

  it("id lists are split into small groups", () => {
    const groups = chunk(Array.from({ length: 401 }, (_, i) => i));
    expect(groups.length).toBe(9);
    expect(Math.max(...groups.map((g) => g.length))).toBe(50);
  });
});
