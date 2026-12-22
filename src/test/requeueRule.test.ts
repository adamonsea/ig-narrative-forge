import { describe, expect, it } from "vitest";
import { mayQueueAgain } from "@/lib/requeueRule";

const base = { hasStory: false, activeJob: false, skippedBefore: false };

describe("Autopilot re-queue rule", () => {
  it("queues an item with no story, no job and no past skip", () => {
    expect(mayQueueAgain(base)).toBe(true);
  });
  it("never queues an item that was already skipped as a repeat", () => {
    expect(mayQueueAgain({ ...base, skippedBefore: true })).toBe(false);
  });
  it("never queues an item that has a story or a job in progress", () => {
    expect(mayQueueAgain({ ...base, hasStory: true })).toBe(false);
    expect(mayQueueAgain({ ...base, activeJob: true })).toBe(false);
  });
  it("lets the owner queue a skipped item by hand, but not one with a story", () => {
    expect(mayQueueAgain({ ...base, skippedBefore: true, byHand: true })).toBe(true);
    expect(mayQueueAgain({ ...base, hasStory: true, byHand: true })).toBe(false);
  });
});
