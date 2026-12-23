import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Play } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { feedBrandPalette, toCss } from "@/lib/feedBrandColor";
import { PLATFORM_NAME, embedShape, embedSrc, fbPostScale, fbPostWidth, openLabel, type FeedLink, type LinkPlatform } from "@/lib/socialLinks";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = supabase.rpc.bind(supabase) as any;
type CardLink = Pick<FeedLink, "platform" | "url" | "kind" | "headline" | "posted_by" | "yt_thumbnail_url"> & { id?: string };

const TALL: CSSProperties = { width: "min(100%, calc(72dvh * 9 / 16))" };
/** Facebook's post player does not say how tall it is, so it gets a fixed frame: a short post leaves space below, a very long one ends at the frame. */
const POST_HEIGHT = 640;
const LINK = "inline-flex min-h-11 items-center rounded underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-feed-card-foreground";

/**
 * A post the feed's owner picked by link (Facebook, Instagram, YouTube). Before the tap it is our own card:
 * the owner's headline, who posted it, the platform's name and one button. Nothing is asked of Facebook or
 * Instagram until the reader taps, and the choice is not remembered. After the tap the platform's own player
 * opens in the same card. "View on …" always shows; "Report" tells the owner and hides nothing by itself.
 */
export function SocialLinkCard({ link, brandColor, preview = false }: { link: CardLink; brandColor?: string | null | undefined; preview?: boolean }) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [height, setHeight] = useState<number | null>(null);
  const [report, setReport] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const frame = useRef<HTMLIFrameElement>(null);
  const name = PLATFORM_NAME[link.platform as LinkPlatform] ?? "the platform";
  const shape = embedShape(link.platform, link.kind);
  const wrap = useRef<HTMLDivElement>(null);
  const [cardWidth, setCardWidth] = useState(0);
  // The width the post player is asked for is fixed when it opens, so resizing never reloads it; only the scale follows the card.
  const [playerWidth, setPlayerWidth] = useState<number | null>(null);
  const post = shape === "post";
  const src = post ? (playerWidth ? embedSrc(link, playerWidth) : embedSrc(link)) : embedSrc(link);
  const scale = post && playerWidth ? fbPostScale(cardWidth, playerWidth) : 1;
  const tall = shape === "tall";
  const palette = feedBrandPalette(brandColor);
  const vars = {
    "--pick-fill": toCss(palette.light.fill), "--pick-on": toCss(palette.light.onFill),
    "--pick-fill-dark": toCss(palette.dark.fill), "--pick-on-dark": toCss(palette.dark.onFill),
  } as CSSProperties;

  // Instagram's player says how tall it is once loaded; the frame follows so nothing is cropped.
  useEffect(() => {
    if (!open || shape !== "measured") return;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== "https://www.instagram.com" || e.source !== frame.current?.contentWindow) return;
      try {
        const d = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
        const h = Number(d?.details?.height);
        if (d?.type === "MEASURE" && h >= 200 && h <= 1600) setHeight(Math.round(h));
      } catch { /* not ours */ }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [open, shape]);

  // Facebook's post player has a minimum width. It gets the card's full width, and is scaled down evenly on narrower cards, so nothing is cut off.
  useEffect(() => {
    if (!open || !post) return;
    const el = wrap.current;
    if (!el) return;
    const measure = () => { const w = el.clientWidth; setCardWidth(w); setPlayerWidth((p) => p ?? fbPostWidth(w)); };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, post]);

  const send = async () => {
    if (!link.id) return;
    setReport("sending");
    try {
      const { error } = await rpc("report_social_link", { p_link_id: link.id });
      setReport(error ? "failed" : "sent");
    } catch { setReport("failed"); }
  };

  const box = shape === "wide" ? "aspect-video" : tall ? "aspect-[9/16]" : "";
  const boxStyle: CSSProperties = tall ? TALL : shape === "measured" ? { height: height ?? (link.kind === "post" ? 620 : 760) } : {};
  const thumb = link.platform === "youtube" && link.yt_thumbnail_url ? link.yt_thumbnail_url : null;

  return (
    <article aria-label={`${name}: ${link.headline}`} style={vars} className="mx-auto w-full max-w-md overflow-hidden rounded-2xl bg-feed-card text-feed-card-foreground">
      <div className="h-1.5 bg-(--pick-fill) dark:bg-(--pick-fill-dark)" aria-hidden="true" />
      <div className="space-y-4 p-4 sm:p-6">
        <header className="space-y-2">
          <p className="text-sm font-semibold">{name}</p>
          <h3 className="text-balance break-words text-2xl font-semibold leading-tight sm:text-3xl">{link.headline}</h3>
          <p className="break-words text-base text-feed-card-foreground/80">Posted by {link.posted_by}</p>
        </header>

        {open && src && post ? (
          <div ref={wrap} className="relative -mx-4 overflow-hidden bg-feed-card sm:-mx-6" style={{ height: Math.round(POST_HEIGHT * scale) }} data-testid="social-embed">
            {!loaded && <span role="status" aria-label={`Loading from ${name}`} className="absolute inset-0 animate-pulse bg-feed-card-foreground/10 motion-reduce:animate-none" />}
            {playerWidth && (
              <iframe
                ref={frame} src={src} title={`${name}: ${link.headline}`} onLoad={() => setLoaded(true)}
                allow="clipboard-write; encrypted-media; web-share" referrerPolicy="strict-origin-when-cross-origin"
                className="absolute top-0 border-0"
                style={{ width: playerWidth, height: POST_HEIGHT, left: Math.max(0, Math.round((cardWidth - playerWidth * scale) / 2)), transform: `scale(${scale})`, transformOrigin: "top left" }}
              />
            )}
          </div>
        ) : open && src ? (
          <div className={`relative mx-auto w-full overflow-hidden rounded-xl bg-feed-card-foreground/10 ${box}`} style={boxStyle} data-testid="social-embed">
            {!loaded && <span role="status" aria-label={`Loading from ${name}`} className="absolute inset-0 animate-pulse bg-feed-card-foreground/10 motion-reduce:animate-none" />}
            <iframe
              ref={frame} src={src} title={`${name}: ${link.headline}`} onLoad={() => setLoaded(true)}
              allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share" allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              className="absolute inset-0 h-full w-full border-0"
            />
          </div>
        ) : open ? (
          <p role="status" className="text-base">This post can't be shown here.</p>
        ) : (
          <div className="space-y-2">
            {thumb && (
              <div className={`mx-auto w-full overflow-hidden rounded-xl bg-feed-card-foreground/10 ${tall ? "aspect-[9/16]" : "aspect-video"}`} style={tall ? TALL : undefined}>
                <img src={thumb} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
              </div>
            )}
            <button type="button" onClick={() => setOpen(true)}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-(--pick-fill) px-6 text-base font-semibold text-(--pick-on) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-feed-card-foreground focus-visible:ring-offset-2 focus-visible:ring-offset-feed-card dark:bg-(--pick-fill-dark) dark:text-(--pick-on-dark)">
              {link.kind !== "post" && <Play className="h-4 w-4 fill-current" aria-hidden="true" />}
              {openLabel(link.kind)}
            </button>
            <p className="text-center text-sm text-feed-card-foreground/80">
              {link.platform === "youtube" ? "Loads from YouTube." : `Loads from ${name}, which may set cookies.`}
            </p>
          </div>
        )}

        <footer className="flex flex-wrap items-center gap-x-4 text-sm text-feed-card-foreground/80">
          <a href={link.url} target="_blank" rel="noopener noreferrer" className={`${LINK} text-feed-card-foreground`}>View on {name}</a>
          {!preview && link.id && (report === "sent"
            ? <span role="status" className="ml-auto inline-flex min-h-11 items-center">Reported</span>
            : (
              <button type="button" onClick={() => { void send(); }} disabled={report === "sending"} aria-label={`Report this post by ${link.posted_by}`} className={`${LINK} ml-auto`}>
                {report === "failed" ? "Couldn't report. Try again" : "Report"}
              </button>
            ))}
        </footer>
      </div>
    </article>
  );
}
