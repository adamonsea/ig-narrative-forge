import { describe, expect, it } from "vitest";
import { heldStoryTag } from "@/lib/holdReason";

describe("heldStoryTag", () => {
  it("says a story Autopilot held is over 3 days old", () => {
    const tag = heldStoryTag("2026-12-21T14:32:38Z");
    expect(tag?.label).toBe("Over 3 days old");
    expect(tag?.detail).toBe("The original is over 3 days old, so Autopilot left it for you.");
  });

  it("follows the age setting", () => {
    expect(heldStoryTag("2026-12-21T14:32:38Z", 36)?.label).toBe("Over 36 hours old");
  });

  it("shows no tag on a story Autopilot never held", () => {
    expect(heldStoryTag(null)).toBeNull();
    expect(heldStoryTag(undefined)).toBeNull();
  });
});
