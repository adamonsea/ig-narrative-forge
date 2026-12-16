/**
 * Paid pictures wait for publication.
 *
 * An AI picture costs money (and the owner's credits), so a story only gets one
 * automatically once it's live: status 'published' and flagged published. Drafts and
 * ready (drip) stories get theirs at the moment they're published, if they still have none.
 * Shared by the story writer, the drip publisher and the Desk's Publish actions.
 */
export interface IllustrationGateStory {
  status?: string | null;
  is_published?: boolean | null;
  cover_illustration_url?: string | null;
  /** Owner turned off "make picture" for this story. */
  skip_auto_illustration?: boolean | null;
}

export interface AutoPictureSettings {
  automation_mode?: string | null;
  auto_illustrate_in_holiday?: boolean | null;
}

/** The story is live in the feed's terms: published status and published flag. */
export function isLiveStory(s: IllustrationGateStory): boolean {
  return s.status === "published" && s.is_published === true;
}

/** A just-published story that still needs its automatic picture (and the owner didn't say no). */
export function needsPublishIllustration(s: IllustrationGateStory): boolean {
  return isLiveStory(s) && !s.cover_illustration_url && s.skip_auto_illustration !== true;
}

/** Autopilot with pictures switched off means no automatic pictures for that feed. */
export function feedAllowsAutoPictures(settings: AutoPictureSettings | null | undefined): boolean {
  return !(settings?.automation_mode === "holiday" && settings?.auto_illustrate_in_holiday === false);
}

export type AutoPictureBlock = "not_live" | "owner_opted_out" | "autopilot_pictures_off";

/**
 * Why an automatic picture must not be drawn for this story, or null when it may.
 * Checked inside story-illustrator for every automated call, so a waiting (draft, ready,
 * queued) story never gets one whichever job asks. The owner's own picture button is
 * not automated and is never blocked by this.
 */
export function automaticPictureBlock(
  s: IllustrationGateStory,
  settings: AutoPictureSettings | null | undefined,
): AutoPictureBlock | null {
  if (!isLiveStory(s)) return "not_live";
  if (s.skip_auto_illustration === true) return "owner_opted_out";
  if (!feedAllowsAutoPictures(settings)) return "autopilot_pictures_off";
  return null;
}

/** Cheapest tier, the same one autopilot uses. */
export const PUBLISH_ILLUSTRATION_MODEL = "gpt-image-2-low";
