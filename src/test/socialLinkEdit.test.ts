import { describe, expect, it, vi } from "vitest";
import { editPickedLink } from "@/lib/socialLinks";
import { saveLink } from "@/lib/socialLinks.server";

const db = vi.hoisted(() => {
  const query = {
    select: vi.fn(), eq: vi.fn(), gt: vi.fn(), maybeSingle: vi.fn(), update: vi.fn(),
  };
  query.select.mockReturnValue(query); query.eq.mockReturnValue(query); query.gt.mockReturnValue(query); query.update.mockReturnValue(query);
  return { from: vi.fn(() => query), query };
});
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: db }));

describe("editing a picked post", () => {
  it("keeps its end date, feed position and reader report unless Show for changes", () => {
    const current = {
      platform: "facebook" as const, headline: "Old words", posted_by: "Council", show_until: "2026-12-30T09:00:00.000Z",
      added_at: "2026-12-20T09:00:00.000Z", reported_at: "2026-12-23T08:00:00.000Z", report_count: 2,
    };
    const edited = editPickedLink(current, { headline: "New words", postedBy: "Town Council", days: 30, changeDays: false }, Date.parse("2026-12-23T09:00:00Z"));
    expect(edited).toEqual({ ...current, headline: "New words", posted_by: "Town Council" });
    expect(editPickedLink(current, { headline: "New words", postedBy: "Town Council", days: 3, changeDays: true }, Date.parse("2026-12-23T09:00:00Z")).show_until)
      .toBe("2026-12-26T09:00:00.000Z");
  });

  it("refuses another feed's post without looking it up or writing anything", async () => {
    db.query.maybeSingle.mockResolvedValue({ data: null });
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const result = await saveLink("feed-b", "user-b", {
      input: "https://www.facebook.com/reel/1708261330373296/", headline: "New words", postedBy: "Council", days: 7,
      edit: { id: "6c23d1ca-1cf1-4a62-bd6f-cb6ec82f1f1a", changeDays: false },
    });
    expect(result).toEqual({ ok: false, reason: "failed" });
    expect(db.query.eq).toHaveBeenCalledWith("topic_id", "feed-b");
    expect(db.query.update).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
