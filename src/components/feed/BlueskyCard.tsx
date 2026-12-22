import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { FeedShort } from "@/lib/socialSources";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = supabase.rpc.bind(supabase) as any;
const when = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" }).format(new Date(iso));
const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; } };

/**
 * A Bluesky post in the reader feed: the words exactly as posted (never rewritten), who posted them and when,
 * the post's link if it has one, and "View on Bluesky". "Report" tells the feed's owner; it hides nothing by itself.
 */
export function BlueskyCard({ item }: { item: FeedShort }) {
  const [report, setReport] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const send = async () => {
    setReport("sending");
    try {
      const { error } = await rpc("report_social_item", { p_item_id: item.id });
      setReport(error ? "failed" : "sent");
    } catch { setReport("failed"); }
  };
  return (
    <article aria-label={`Bluesky post by ${item.account_name}`} className="mx-auto w-full max-w-md rounded-2xl bg-feed-card p-4 text-feed-card-foreground sm:p-6">
      <header className="flex items-center gap-3">
        {item.thumbnail_url
          ? <img src={item.thumbnail_url} alt="" width={48} height={48} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="h-12 w-12 shrink-0 rounded-full object-cover" />
          : <span className="h-12 w-12 shrink-0 rounded-full bg-feed-card-foreground/10" aria-hidden="true" />}
        <div className="min-w-0">
          <p className="truncate text-base font-semibold">{item.account_name}</p>
          {item.account_handle && <p className="truncate text-sm text-feed-card-foreground/70">@{item.account_handle}</p>}
        </div>
      </header>
      <p className="mt-4 whitespace-pre-wrap break-words text-lg leading-relaxed">{item.title}</p>
      {item.linked_url && (
        <a href={item.linked_url} target="_blank" rel="noopener noreferrer nofollow" className="mt-2 inline-flex min-h-11 max-w-full items-center rounded underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-feed-card-foreground">
          <span className="truncate">{host(item.linked_url)}</span>
        </a>
      )}
      <footer className="mt-2 flex flex-wrap items-center gap-x-4 text-sm text-feed-card-foreground/70">
        <time dateTime={item.published_at}>{when(item.published_at)}</time>
        <a href={item.url} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center rounded text-feed-card-foreground underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-feed-card-foreground">View on Bluesky</a>
        {report === "sent"
          ? <span role="status" className="ml-auto inline-flex min-h-11 items-center">Reported</span>
          : (
            <button type="button" onClick={() => { void send(); }} disabled={report === "sending"} aria-label={`Report this post by ${item.account_name}`}
              className="ml-auto inline-flex min-h-11 items-center rounded underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-feed-card-foreground">
              {report === "failed" ? "Couldn't report. Try again" : "Report"}
            </button>
          )}
      </footer>
    </article>
  );
}
