import { useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { InlineError, SaveIndicator, type SaveState } from "@/components/ui/editorial";
import { SettingRow } from "@/components/settings/SettingRow";
import { cn } from "@/lib/utils";
import { feedStyleCardKey } from "@/hooks/useFeedStyleCard";
import { usePictureReferenceSize } from '@/hooks/usePictureReferenceSize';
import { pictureCredits } from "@/lib/rateCard";
import {
  LOOKS, STARTING_LOOKS, MAX_AVOID, MAX_DESCRIPTION, MAX_REFERENCES,
  styleCardFor, usesOwnLook, type StartingLook, type StoredStyleCard,
} from "@/lib/styleCard";
import lookIllustrative from "@/assets/picture-looks/look-illustrative.webp.asset.json";
import lookPhotographic from "@/assets/picture-looks/look-photographic.webp.asset.json";
import lookIcon from "@/assets/picture-looks/look-icon.webp.asset.json";
import lookSatirical from "@/assets/picture-looks/look-satirical.webp.asset.json";

const LOOK_PICTURES: Record<StartingLook, string> = {
  illustrative: lookIllustrative.url, photographic: lookPhotographic.url, icon: lookIcon.url, satirical: lookSatirical.url,
};
const MAX_UPLOAD = 3 * 1024 * 1024;
const PREVIEW_COUNT = 3;

export interface StyleCardDraft {
  look: StartingLook | null;
  description: string;
  avoid: string;
  /** Undefined = the look's own examples (the house examples for Illustrative). */
  references: string[] | undefined;
}

export function draftFor(feed: { illustration_style?: string | null | undefined; picture_style_card?: unknown }): StyleCardDraft {
  const card = styleCardFor({ illustration_style: feed.illustration_style ?? null, picture_style_card: feed.picture_style_card });
  return { look: card.look, description: card.description, avoid: card.avoid, references: card.references ?? undefined };
}

const sameDraft = (a: StyleCardDraft, b: StyleCardDraft) =>
  a.look === b.look && a.description.trim() === b.description.trim() && a.avoid.trim() === b.avoid.trim()
  && JSON.stringify(a.references ?? null) === JSON.stringify(b.references ?? null);

/** True when this draft sends example pictures with each picture, which sets the price. */
export function draftHasReferences(d: StyleCardDraft): boolean {
  return d.references ? d.references.length > 0 : Boolean(d.look && LOOKS[d.look].houseReferences);
}

/** True when this draft's own example pictures and description set the look (the same rule the artist uses). */
export function draftUsesOwnLook(d: StyleCardDraft): boolean {
  if (!d.look || d.references === undefined) return false;
  return usesOwnLook(styleCardFor({ picture_style_card: { look: d.look, description: d.description, avoid: d.avoid, references: d.references } }));
}

/** The card's fields: starting look, description, avoid line and example pictures. Controlled; shown on /design. */
export function StyleCardFields({ draft, onChange, onAddPicture, adding = false, disabled = false }: {
  draft: StyleCardDraft;
  onChange: (next: StyleCardDraft) => void;
  onAddPicture?: (file: File) => void;
  adding?: boolean | undefined;
  disabled?: boolean | undefined;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const house = draft.references === undefined && Boolean(draft.look && LOOKS[draft.look].houseReferences);
  const own = draft.references ?? [];
  return (
    <div className="space-y-6">
      <div role="radiogroup" aria-label="Look" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {STARTING_LOOKS.map((look) => {
          const on = draft.look === look;
          return (
            <button key={look} type="button" role="radio" aria-checked={on} disabled={disabled}
              onClick={() => onChange({ look, description: LOOKS[look].description, avoid: LOOKS[look].avoid, references: undefined })}
              className={cn("overflow-hidden rounded-xl border text-left transition-colors disabled:opacity-60", on ? "border-purple-bright ring-2 ring-purple-bright/30" : "border-border hover:border-foreground/30")}>
              <img src={LOOK_PICTURES[look]} alt="" width={480} height={320} loading="lazy" className="aspect-[3/2] w-full object-cover" />
              <span className="block px-3 py-2 text-base font-medium">{LOOKS[look].label}</span>
            </button>
          );
        })}
      </div>

      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="style-description" className="text-base font-medium">Description</label>
            <Textarea id="style-description" value={draft.description} maxLength={MAX_DESCRIPTION} rows={3} disabled={disabled}
              onChange={(e) => onChange({ ...draft, description: e.target.value })} className="text-base" />
          </div>
          <div className="space-y-2">
            <label htmlFor="style-avoid" className="text-base font-medium">Avoid</label>
            <Input id="style-avoid" value={draft.avoid} maxLength={MAX_AVOID} disabled={disabled}
              onChange={(e) => onChange({ ...draft, avoid: e.target.value })} className="h-11 text-base" />
          </div>
        </div>
        <dl className="space-y-3 rounded-xl bg-muted p-4 text-sm">
          <div>
            <dt className="font-medium">Works</dt>
            <dd className="text-muted-foreground">“Cut-paper shapes, three flat colours, no outlines.”</dd>
          </div>
          <div>
            <dt className="font-medium">Too vague</dt>
            <dd className="text-muted-foreground">“Modern and eye-catching.”</dd>
          </div>
          <div>
            <dt className="font-medium">Examples</dt>
            <dd className="text-muted-foreground">Two or three pictures in one style work best. Mixed styles blur the look.</dd>
          </div>
        </dl>
      </div>

      <div className="space-y-2">
        <p className="text-base font-medium">Example pictures</p>
        <div className="flex flex-wrap items-center gap-3">
          {house && <p className="text-base text-muted-foreground">Curatr's own examples.</p>}
          {own.map((url) => (
            <span key={url} className="relative">
              <img src={url} alt="Example picture" loading="lazy" className="h-20 w-28 rounded-lg border border-border object-cover" />
              <button type="button" disabled={disabled} aria-label="Remove example picture" title="Remove"
                onClick={() => onChange({ ...draft, references: own.filter((u) => u !== url) })}
                className="absolute -right-3 -top-3 flex h-11 w-11 items-center justify-center">
                <span className="flex h-6 w-6 items-center justify-center rounded-full border border-border bg-background"><X className="h-3.5 w-3.5" aria-hidden="true" /></span>
              </button>
            </span>
          ))}
          {onAddPicture && own.length < MAX_REFERENCES && (
            <>
              <Button type="button" variant="outline" className="h-11" disabled={disabled || adding} onClick={() => fileRef.current?.click()}>
                <Plus className="mr-2 h-4 w-4" aria-hidden="true" />{adding ? "Adding" : "Add"}
              </Button>
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Add an example picture"
                onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) onAddPicture(file); }} />
            </>
          )}
          {draft.references !== undefined && draft.look && LOOKS[draft.look].houseReferences && (
            <Button type="button" variant="ghost" className="h-11" disabled={disabled} onClick={() => onChange({ ...draft, references: undefined })}>Use Curatr's</Button>
          )}
        </div>
        {draftUsesOwnLook(draft) && <p className="text-base text-muted-foreground">Your pictures and description set the look.</p>}
        <p className="text-sm text-muted-foreground">Only add pictures you have the right to use. Up to {MAX_REFERENCES}.</p>
      </div>
    </div>
  );
}

/** Three preview pictures from the feed's own stories. Shown on /design. */
export function StylePreviews({ pictures, drawing }: { pictures: Array<{ title: string; url: string }>; drawing: boolean }) {
  if (!drawing && pictures.length === 0) return null;
  return (
    <ul className="grid gap-3 sm:grid-cols-3" aria-busy={drawing}>
      {drawing
        ? Array.from({ length: PREVIEW_COUNT }, (_, i) => <li key={i}><Skeleton className="aspect-[3/2] w-full rounded-xl" /></li>)
        : pictures.map((p) => (
          <li key={p.url} className="space-y-2">
            <img src={p.url} alt={`Preview for: ${p.title}`} className="aspect-[3/2] w-full rounded-xl border border-border object-cover" />
            <p className="line-clamp-2 text-sm text-muted-foreground">{p.title}</p>
          </li>
        ))}
    </ul>
  );
}

const fileToBase64 = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(file);
});

/** What went wrong, in the owner's words. The raw message stays in the console. */
async function plainError(error: unknown, fallback: string): Promise<string> {
  let detail = "";
  try { detail = JSON.stringify(await (error as { context?: Response }).context?.clone().json()); } catch { /* no body */ }
  console.warn("Picture style:", error, detail);
  if (/credit/i.test(detail)) return "Not enough credits for the previews.";
  if (/over 3MB/i.test(detail)) return "That picture is over 3MB. Try a smaller one.";
  if (/JPG, PNG or WebP/i.test(detail)) return "Use a JPG, PNG or WebP picture.";
  return fallback;
}

/**
 * Settings → Pictures: the feed's one picture style. An edited card is previewed on three of the
 * feed's own stories before it is used; every picture for the feed then follows it.
 */
export function PictureStyleCard({ topicId, illustrationStyle, card, onSaved }: {
  topicId: string;
  illustrationStyle: string | null | undefined;
  card: unknown;
  onSaved: (values: Record<string, unknown>) => void;
}) {
  const qc = useQueryClient();
  const saved = useMemo(() => draftFor({ illustration_style: illustrationStyle, picture_style_card: card }), [illustrationStyle, card]);
  const referenceSize = usePictureReferenceSize();
  const [draft, setDraft] = useState<StyleCardDraft>(saved);
  const [state, setState] = useState<SaveState>(null);
  const [adding, setAdding] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [pictures, setPictures] = useState<Array<{ title: string; url: string }>>([]);
  /** The draft the previews on screen were drawn with. */
  const [previewed, setPreviewed] = useState<StyleCardDraft | null>(null);
  const [noStories, setNoStories] = useState(false);
  const [error, setError] = useState<{ message: string; retry?: (() => void) | undefined } | null>(null);

  const dirty = !sameDraft(draft, saved);
  const ready = previewed !== null && sameDraft(previewed, draft);
  const each = pictureCredits({ tier: "standard", references: draftHasReferences(draft), smallerReferences: referenceSize.data, satirical: draft.look === "satirical" });
  const stored = (d: StyleCardDraft): StoredStyleCard | null => d.look ? {
    look: d.look, description: d.description.trim(), avoid: d.avoid.trim(), ...(d.references ? { references: d.references } : {}),
  } : null;

  const change = (next: StyleCardDraft) => { setDraft(next); setState(null); setError(null); };

  const addPicture = async (file: File) => {
    setError(null);
    if (file.size > MAX_UPLOAD) { setError({ message: "That picture is over 3MB. Try a smaller one." }); return; }
    setAdding(true);
    try {
      const { data, error: err } = await supabase.functions.invoke("story-illustrator", {
        body: { styleReference: "upload", topicId, data: await fileToBase64(file) },
      });
      if (err || !data?.url) throw err ?? new Error("no url");
      setDraft((d) => ({ ...d, references: [...(d.references ?? []), data.url as string].slice(0, MAX_REFERENCES) }));
      setState(null);
    } catch (e) {
      setError({ message: await plainError(e, "Couldn't add that picture. Try again."), retry: () => void addPicture(file) });
    } finally { setAdding(false); }
  };

  const preview = async () => {
    const cardToTry = stored(draft);
    if (!cardToTry) return;
    setError(null); setDrawing(true); setPictures([]); setPreviewed(null); setNoStories(false);
    try {
      const { data: list, error: listError } = await supabase.functions.invoke("story-illustrator", { body: { styleReference: "stories", topicId } });
      if (listError) throw listError;
      const stories = ((list?.stories ?? []) as Array<{ id: string; title: string }>).slice(0, PREVIEW_COUNT);
      if (stories.length === 0) { setNoStories(true); setPreviewed(draft); return; }
      const results = await Promise.all(stories.map(async (s) => {
        const { data, error: err } = await supabase.functions.invoke("story-illustrator", {
          body: { storyId: s.id, model: "gpt-image-2-low", previewCard: cardToTry },
        });
        if (err || !data?.illustration_url) return { failed: err ?? new Error("no picture") };
        return { title: s.title, url: data.illustration_url as string };
      }));
      const drawn = results.filter((r): r is { title: string; url: string } => "url" in r);
      if (drawn.length === 0) throw (results[0] as { failed: unknown }).failed;
      setPictures(drawn); setPreviewed(draft);
    } catch (e) {
      setError({ message: await plainError(e, "Couldn't draw the previews. Try again."), retry: () => void preview() });
    } finally { setDrawing(false); }
  };

  const save = async () => {
    const next = stored(draft);
    if (!next) return;
    setState("saving"); setError(null);
    const values = { picture_style_card: next, illustration_style: LOOKS[next.look].style };
    const { error: err } = await supabase.from("topics").update({ ...values, updated_at: new Date().toISOString() } as never).eq("id", topicId);
    if (err) { console.warn("Picture style save:", err.message); setState("not-saved"); setError({ message: "Couldn't save the style. Try again.", retry: () => void save() }); return; }
    onSaved(values);
    void qc.invalidateQueries({ queryKey: feedStyleCardKey(topicId) });
    setPictures([]); setPreviewed(null); setNoStories(false); setState("saved");
  };

  return (
    <SettingRow id="picture-style" label="Picture style" hint="Every picture in this feed follows it." stack>
      <div className="space-y-6">
        <StyleCardFields draft={draft} onChange={change} onAddPicture={(f) => void addPicture(f)} adding={adding} disabled={drawing || state === "saving"} />
        {error && <InlineError message={error.message} {...(error.retry ? { actionLabel: "Try again", onAction: error.retry } : {})} />}
        <StylePreviews pictures={pictures} drawing={drawing} />
        {noStories && ready && <p className="text-base text-muted-foreground">No live stories to preview on yet.</p>}
        {(dirty || state) && (
          <div className="flex flex-wrap items-center gap-3">
            {dirty && draft.look && (ready
              ? <Button className="h-11" onClick={() => void save()} disabled={state === "saving"}>Use this style</Button>
              : <Button className="h-11" onClick={() => void preview()} disabled={drawing || adding || referenceSize.isPending || referenceSize.isError}>{drawing ? "Drawing previews" : "Preview"}</Button>)}
            {dirty && ready && !noStories && <Button variant="outline" className="h-11" onClick={() => void preview()} disabled={state === "saving"}>Preview again</Button>}
            {dirty && <Button variant="ghost" className="h-11" onClick={() => { setDraft(saved); setPictures([]); setPreviewed(null); setNoStories(false); setError(null); }} disabled={drawing || state === "saving"}>Cancel</Button>}
            {dirty && !ready && draft.look && <span className="text-sm text-muted-foreground">{referenceSize.isPending ? "Loading picture prices…" : referenceSize.isError ? "Picture prices unavailable" : `${PREVIEW_COUNT} pictures, ${each * PREVIEW_COUNT} credits`}</span>}
            <SaveIndicator state={state} />
          </div>
        )}
      </div>
    </SettingRow>
  );
}
