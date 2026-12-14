import { describe, expect, it } from "vitest";
import { sourceErrorMessage } from "@/lib/userFacingError";

describe("source errors shown to owners", () => {
  it("never exposes a stored technical error", () => {
    const raw = 'duplicate key value violates constraint "events_source_key"; password=secret';
    const shown = sourceErrorMessage(raw);
    expect(shown).not.toContain(raw);
    expect(shown).not.toContain("password");
    expect(shown).not.toContain("constraint");
  });

  it("uses human wording for unreachable sites, missing pages and blocked visits", () => {
    expect(sourceErrorMessage(new Error("fetch failed: 503"))).toBe("This site couldn't be reached. Curatr will check again automatically.");
    expect(sourceErrorMessage(new Error("HTTP 404"))).toBe("This page couldn't be found. The link may have changed.");
    expect(sourceErrorMessage(new Error("403 Forbidden"))).toBe("This site is blocking Curatr's visits.");
  });

  it("does not blame the site for Curatr's own storage or code failures", () => {
    expect(sourceErrorMessage("permission denied for table events")).toBe("Curatr couldn't finish the last check. Try again.");
    expect(sourceErrorMessage("TypeError: Cannot read properties of undefined")).toBe("Curatr couldn't finish the last check. Try again.");
  });
});
