import { useState } from "react";
import { Play } from "lucide-react";
import { embedUrl, type FeedShort } from "@/lib/socialSources";

/**
 * A YouTube Short in the reader feed: a tall card with the Short's own cover, title and channel.
 * Nothing from YouTube loads until the reader taps play; then YouTube's own player takes the card,
 * with nothing drawn over it. "Watch on YouTube" always sits under the card.
 */
export function ShortCard({ item }: { item: FeedShort }) {
  const [playing, setPlaying] = useState(false);
  return (
    <article aria-label={`YouTube Short: ${item.title}`} className="mx-auto" style={{ width: "min(100%, 380px, calc(72dvh * 9 / 16))", minWidth: "min(100%, 220px)" }}>
      <div className="relative aspect-[9/16] w-full overflow-hidden rounded-2xl bg-feed-cover-ink">
        {playing ? (
          <iframe
            src={embedUrl(item.external_id)} title={item.title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen referrerPolicy="strict-origin-when-cross-origin"
            className="absolute inset-0 h-full w-full border-0"
          />
        ) : (
          <button type="button" onClick={() => setPlaying(true)} aria-label={`Play: ${item.title}`}
            className="group absolute inset-0 block h-full w-full text-left focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-feed-cover-text">
            {item.thumbnail_url && <img src={item.thumbnail_url} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />}
            <span className="absolute inset-0 bg-linear-to-t from-feed-cover-ink via-feed-cover-ink/20 to-transparent" aria-hidden="true" />
            <span className="absolute left-1/2 top-1/2 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-feed-cover-ink/70 text-feed-cover-text transition-transform group-hover:scale-105 motion-reduce:transition-none" aria-hidden="true">
              <Play className="h-7 w-7 translate-x-0.5 fill-current" />
            </span>
            <span className="absolute inset-x-0 bottom-0 space-y-1 p-4 text-feed-cover-text">
              <span className="line-clamp-3 block text-lg font-semibold leading-snug">{item.title}</span>
              <span className="block truncate text-sm">{item.account_name}</span>
            </span>
          </button>
        )}
      </div>
      <div className="flex items-center justify-between gap-3 pt-1 text-sm text-feed-on-background-muted">
        <span className="min-w-0 truncate">YouTube Short</span>
        <a href={item.url} target="_blank" rel="noopener" className="inline-flex min-h-11 shrink-0 items-center rounded text-feed-on-background underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-feed-on-background">Watch on YouTube</a>
      </div>
    </article>
  );
}
