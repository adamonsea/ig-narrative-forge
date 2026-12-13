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

  it("distinguishes an unreachable site from a missing page", () => {
    expect(sourceErrorMessage(new Error("fetch failed: 503"))).toBe("We couldn't reach this site.");
    expect(sourceErrorMessage(new Error("HTTP 404"))).toContain("Check the link");
  });
});
