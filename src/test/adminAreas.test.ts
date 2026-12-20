import { describe, expect, it } from "vitest";
import { ADMIN_AREAS, adminAreaForTab } from "@/lib/adminAreas";

describe("super admin areas", () => {
  it("has the six areas, each with a one-line description", () => {
    expect(ADMIN_AREAS.map((a) => a.id)).toEqual(["overview", "customers", "agencies", "costs", "growth", "tools"]);
    for (const a of ADMIN_AREAS) expect(a.line.length).toBeGreaterThan(10);
  });
  it("sends old tab links to the matching area", () => {
    expect(adminAreaForTab("health")).toBe("overview");
    expect(adminAreaForTab("agencies")).toBe("agencies");
    expect(adminAreaForTab("customers")).toBe("customers");
    expect(adminAreaForTab("tools")).toBe("tools");
    expect(adminAreaForTab(undefined)).toBe("overview");
    expect(adminAreaForTab("nonsense")).toBe("overview");
  });
});
