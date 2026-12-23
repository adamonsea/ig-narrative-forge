/** Social posts picked by link, in the app: the shared rules (re-exported) plus the sentences and Desk shapes the screens use. */
export * from "../../supabase/functions/_shared/socialLinks.ts";
import { PLATFORM_NAME, type LinkKind, type LinkPlatform } from "../../supabase/functions/_shared/socialLinks.ts";

export interface DeskLink {
  id: string; platform: string; url: string; external_id: string; kind: string; headline: string; posted_by: string;
  yt_thumbnail_url: string | null; show_until: string; added_at: string; reported_at: string | null;
}

export type LinkCheck =
  | { ok: true; platform: LinkPlatform; kind: LinkKind; url: string; externalId: string; postedBy: string; headline: string; thumbnail: string | null;
      existing: { headline: string; postedBy: string; days: number } | null }
  | { ok: false; reason: "not_social" | "off" | "unsupported" | "full_link" | "not_found" | "no_key" | "quota" | "failed"; platform?: LinkPlatform };
export type LinkSave = { ok: true; updated: boolean } | { ok: false; reason: Exclude<LinkCheck, { ok: true }>["reason"] | "fields"; platform?: LinkPlatform };

/** The one sentence shown when a link can't be added. */
export function linkAddError(reason: string, platform?: LinkPlatform): string {
  const name = platform ? PLATFORM_NAME[platform] : "that platform";
  if (reason === "off") return `Links from ${name} can't be added to this feed yet.`;
  if (reason === "unsupported") return `That isn't a single post. Paste the link to one public ${name} post or video.`;
  if (reason === "full_link") return "That's a share link. Open it in your browser, then paste the address it lands on.";
  if (reason === "not_found") return "We couldn't find that post. It may be private or deleted.";
  if (reason === "no_key" || reason === "quota") return "YouTube links can't be checked right now. Try again later.";
  if (reason === "fields") return "Add a headline and who posted it.";
  return "The link couldn't be added. Try again.";
}

/** "Play video" for anything that plays, "Show post" otherwise. */
export const openLabel = (kind: string) => (kind === "post" ? "Show post" : "Play video");
