import { describe, expect, it } from "vitest";
import { slidePrefetchIds } from "@/lib/deskSlidePrefetch";

describe("slidePrefetchIds", () => {
  it("loads words for a waiting story however far down the list it sits", () => {
    const stories = [
      ...Array.from({ length: 328 }, (_, i) => ({ id: `p${i}`, status: "published" })),
      { id: "old-source-draft", status: "draft" },
    ];
    const ids = slidePrefetchIds(stories);
    expect(ids).toHaveLength(329);
    expect(ids[0]).toBe("old-source-draft");
  });

  it("keeps list order within each group", () => {
    expect(slidePrefetchIds([
      { id: "a", status: "published" }, { id: "b", status: "ready" },
      { id: "c", status: "archived" }, { id: "d", status: "draft" },
    ])).toEqual(["b", "d", "a", "c"]);
  });
});
