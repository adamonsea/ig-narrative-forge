import { describe, expect, it } from "vitest";
import { sentFor, sentLine, sentTime } from "@/lib/storySend";

const now = new Date("2026-12-27T18:00:00");
const board = {
  destinations: [{ id: "a", kind: "slack" as const, label: "#curatr-test · Acme" }],
  sent: [
    { storyId: "s1", destinationId: "b", label: "#clients", at: "2026-12-27T15:10:00" },
    { storyId: "s1", destinationId: "a", label: "#curatr-test", at: "2026-12-27T14:02:00" },
    { storyId: "s2", destinationId: "a", label: "#curatr-test", at: "2026-12-26T09:30:00" },
  ],
};

describe("where a Desk story was sent", () => {
  it("reads as one quiet line, oldest first, for that story only", () => {
    expect(sentLine(sentFor(board, "s1"), now)).toBe("Sent to #curatr-test 14:02 · #clients 15:10");
    expect(sentLine(sentFor(board, "none"), now)).toBeNull();
    expect(sentLine(sentFor(null, "s1"), now)).toBeNull();
  });
  it("gives the day when it wasn't today", () => {
    expect(sentTime("2026-12-26T09:30:00", now)).toBe("26 Dec 09:30");
  });
});
