import { Button } from "@/components/ui/button";
import { useTopicSocial } from "@/hooks/useTopicSocial";
import { shortAge, type SocialItem } from "@/lib/socialSources";
import { DeskCard, MetaLine } from "./DeskCard";

const KIND = {
  youtube: { label: "YouTube Short", one: "Short", many: "Shorts", open: "Watch", live: "Shorts in the feed" },
  bluesky: { label: "Bluesky", one: "post", many: "posts", open: "View", live: "Posts in the feed" },
} as const;
type Platform = keyof typeof KIND;
const PLATFORMS: Platform[] = ["youtube", "bluesky"];

/**
 * Social items on the Desk (YouTube Shorts, Bluesky posts): new ones wait for the owner's OK (never Autopilot,
 * never written or illustrated). Reported posts remain pinned for review; approved posts belong in Live now.
 */
export function SocialPoolShelf({ topicId, area = "pool" }: { topicId: string; area?: "pool" | "live" }) {
  const { social, setItemStatus } = useTopicSocial(topicId);
  if (!social.enabled || social.items.length === 0) return null;
  const now = Date.now();
  const of = (p: Platform, status: SocialItem["status"]) => social.items.filter((i) => i.platform === p && i.status === status);
  const reported = social.items.filter((i) => i.status === "approved" && i.reported_at);
  const meta = (i: SocialItem) => {
    const k = KIND[i.platform as Platform] ?? KIND.youtube;
    return (
      <MetaLine parts={[k.label, i.account_name, shortAge(i.published_at, now),
        <a key="open" href={i.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="rounded underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{k.open}</a>]} />
    );
  };
  const amber = "space-y-2 rounded-xl border border-attention/50 bg-attention-soft p-3";
  const amberTitle = "flex items-center gap-2 text-base font-semibold text-attention-foreground";
  const dot = <span className="h-2 w-2 rounded-full bg-attention" aria-hidden="true" />;
  return (
    <>
      {area === "pool" && reported.length > 0 && (
        <section aria-labelledby="social-reported" className={amber}>
          <h4 id="social-reported" className={amberTitle}>{dot}{reported.length === 1 ? "A reader reported 1 post" : `Readers reported ${reported.length} posts`}</h4>
          {reported.map((i) => (
            <DeskCard key={i.id} title={i.title} thumbnailUrl={i.thumbnail_url} meta={meta(i)} pinActions
              actions={<>
                <Button type="button" size="sm" variant="ghost" className="min-h-11" onClick={() => { void setItemStatus(i.id, "approved"); }}>Keep</Button>
                <Button type="button" size="sm" className="min-h-11" onClick={() => { void setItemStatus(i.id, "skipped"); }}>Hide</Button>
              </>} />
          ))}
        </section>
      )}
      {area === "pool" && PLATFORMS.map((p) => {
        const waiting = of(p, "pool");
        if (waiting.length === 0) return null;
        return (
          <section key={p} aria-labelledby={`${p}-to-check`} className={amber}>
            <h4 id={`${p}-to-check`} className={amberTitle}>{dot}{waiting.length === 1 ? `1 ${KIND[p].one} needs your OK` : `${waiting.length} ${KIND[p].many} need your OK`}</h4>
            {waiting.map((i) => (
              <DeskCard key={i.id} title={i.title} thumbnailUrl={i.thumbnail_url} meta={meta(i)} pinActions
                actions={<>
                  <Button type="button" size="sm" variant="ghost" className="min-h-11" onClick={() => { void setItemStatus(i.id, "skipped"); }}>Skip</Button>
                  <Button type="button" size="sm" className="min-h-11" onClick={() => { void setItemStatus(i.id, "approved"); }}>Approve</Button>
                </>} />
            ))}
          </section>
        );
      })}
      {area === "live" && PLATFORMS.map((p) => {
        const live = of(p, "approved");
        if (live.length === 0) return null;
        return (
          <section key={p} aria-labelledby={`${p}-live`} className="space-y-2">
            <h4 id={`${p}-live`} className="text-sm font-medium text-muted-foreground">{KIND[p].live} · {live.length}</h4>
            {live.map((i) => (
              <DeskCard key={i.id} title={i.title} thumbnailUrl={i.thumbnail_url} meta={meta(i)}
                actions={<Button type="button" size="sm" variant="ghost" className="min-h-11" onClick={() => { void setItemStatus(i.id, "skipped"); }}>Remove</Button>} />
            ))}
          </section>
        );
      })}
    </>
  );
}
