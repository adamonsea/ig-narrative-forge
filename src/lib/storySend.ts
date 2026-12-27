import type { SendBoard, StorySent } from "@/lib/slackRules";

/** "14:02" for today, "27 Dec 14:02" for another day. */
export function sentTime(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === now.toDateString() ? time : `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} ${time}`;
}

/** Where one story has gone, oldest first. */
export const sentFor = (board: SendBoard | null | undefined, storyId: string): StorySent[] =>
  (board?.sent ?? []).filter((s) => s.storyId === storyId).sort((a, b) => a.at.localeCompare(b.at));

/** Destinations one story is still on its way to. */
export const waitingFor = (board: SendBoard | null | undefined, storyId: string): string[] =>
  (board?.waiting ?? []).filter((w) => w.storyId === storyId).map((w) => w.destinationId);

/** The quiet line under a Desk story: "Sent to #curatr-test 14:02", one entry per place it went. */
export function sentLine(sent: StorySent[], now: Date = new Date()): string | null {
  return sent.length ? `Sent to ${sent.map((s) => `${s.label} ${sentTime(s.at, now)}`).join(" · ")}` : null;
}
