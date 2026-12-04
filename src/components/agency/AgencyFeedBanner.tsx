import { useEffect, useState } from "react";
import { agencyRpc, PAUSE_LABEL } from "./agencyApi";

interface Status { agency: string; pause: string | null; hold_message: string | null; credits: number; low: boolean }

const MESSAGES: Record<string, string> = {
  agency_empty: "This feed is out of credits. New stories and pictures are paused. Your live feed stays up.",
  agency_hold: "This account is on hold. New stories and pictures are paused. Your live feed stays up.",
  agency_unpaid: "The card payment did not go through. New stories and pictures are paused. Your live feed stays up.",
};

/** Desk banner for agency feeds only; renders nothing for every other feed. */
export function AgencyFeedBanner({ topicId }: { topicId: string | null | undefined }) {
  const [s, setS] = useState<Status | null>(null);
  useEffect(() => {
    let live = true;
    if (!topicId) return;
    agencyRpc<Status | null>("agency_feed_status", { p_topic: topicId }).then((v) => { if (live) setS(v); }, () => undefined);
    return () => { live = false; };
  }, [topicId]);
  if (!s || (!s.pause && !s.low)) return null;
  const text = s.pause
    ? `${MESSAGES[s.pause] ?? PAUSE_LABEL[s.pause] ?? ""}${s.pause === "agency_hold" && s.hold_message ? ` ${s.hold_message}` : ""}`
    : "This feed has used 80% of its credits. If it runs out, new stories stop arriving and being written, and pictures stop being made. Published stories and the live feed stay up.";
  return (
    <div role="status" className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${s.pause ? "border-destructive/30 bg-destructive-soft" : "border-attention/40 bg-attention-soft"}`}>
      <span>{text}</span>
      <a href="/agency" className="font-medium underline underline-offset-4">Credits</a>
    </div>
  );
}
