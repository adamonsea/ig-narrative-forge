import { Button } from "@/components/ui/button";
import { useTopicSocial } from "@/hooks/useTopicSocial";
import { shortAge, type SocialItem } from "@/lib/socialSources";
import { DeskCard, MetaLine } from "./DeskCard";

/**
 * YouTube Shorts on the Desk: new ones wait in the Story pool for the owner's OK (never Autopilot,
 * never written or illustrated); approved ones are listed with a way to take them out of the feed.
 */
export function SocialPoolShelf({ topicId }: { topicId: string }) {
  const { social, setItemStatus } = useTopicSocial(topicId);
  if (!social.enabled) return null;
  const waiting = social.items.filter((i) => i.status === "pool");
  const live = social.items.filter((i) => i.status === "approved");
  if (waiting.length === 0 && live.length === 0) return null;
  const now = Date.now();
  const meta = (i: SocialItem) => (
    <MetaLine parts={["YouTube Short", i.account_name, shortAge(i.published_at, now),
      <a key="watch" href={i.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="rounded underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Watch</a>]} />
  );
  return (
    <>
      {waiting.length > 0 && (
        <section aria-labelledby="shorts-to-check" className="space-y-2 rounded-xl border border-attention/50 bg-attention-soft p-3">
          <h4 id="shorts-to-check" className="flex items-center gap-2 text-base font-semibold text-attention-foreground">
            <span className="h-2 w-2 rounded-full bg-attention" aria-hidden="true" />
            {waiting.length === 1 ? "1 Short needs your OK" : `${waiting.length} Shorts need your OK`}
          </h4>
          {waiting.map((i) => (
            <DeskCard key={i.id} title={i.title} thumbnailUrl={i.thumbnail_url} meta={meta(i)} pinActions
              actions={<>
                <Button type="button" size="sm" variant="ghost" className="min-h-11" onClick={() => { void setItemStatus(i.id, "skipped"); }}>Skip</Button>
                <Button type="button" size="sm" className="min-h-11" onClick={() => { void setItemStatus(i.id, "approved"); }}>Approve</Button>
              </>} />
          ))}
        </section>
      )}
      {live.length > 0 && (
        <section aria-labelledby="shorts-live" className="space-y-2">
          <h4 id="shorts-live" className="text-sm font-medium text-muted-foreground">Shorts in the feed · {live.length}</h4>
          {live.map((i) => (
            <DeskCard key={i.id} title={i.title} thumbnailUrl={i.thumbnail_url} meta={meta(i)}
              actions={<Button type="button" size="sm" variant="ghost" className="min-h-11" onClick={() => { void setItemStatus(i.id, "skipped"); }}>Remove</Button>} />
          ))}
        </section>
      )}
    </>
  );
}
