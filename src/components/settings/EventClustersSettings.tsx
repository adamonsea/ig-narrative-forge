import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Pin } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { InlineError } from "@/components/ui/editorial";
import { SettingGroup, SettingRow } from "@/components/settings/SettingRow";
import { WorkspaceDrawer } from "@/components/workspace/WorkspaceDrawer";
import { EventCategoryIllustration } from "@/components/events/EventCategoryIllustration";
import { EVENT_CATEGORY_LABELS, type EventCategory } from "@/components/events/EventCategoryIcon";
import { feedBrandPalette, toCss } from "@/lib/feedBrandColor";
import { groupArt } from "@/lib/eventGroupLook";
import { cn } from "@/lib/utils";
import {
  refreshClusters, reuseGroupPicture, saveGroupPicture, useGroupLibrary, useEventClusters, useSetClusterLook, useSetClusterStatus, type EventCluster,
} from "@/hooks/useEventClusters";

const CATEGORIES = (Object.keys(EVENT_CATEGORY_LABELS) as EventCategory[]).filter((k) => k !== "other");
const lookOf = (c: EventCluster) => ({ pinned: c.pinned, art_category: c.art_category, art_image_url: c.art_image_url, accent_color: c.accent_color });

/** The feed's event groups: on/off, one pin, and each group's picture and colour. */
export function EventClustersSettings({ topicId, swatches, feedColor }: { topicId: string; swatches: string[]; feedColor: string | null }) {
  const { data } = useEventClusters(topicId);
  const set = useSetClusterStatus(topicId);
  const setLook = useSetClusterLook(topicId);
  const [openId, setOpenId] = useState<string | null>(null);
  const decided = (data ?? []).filter((c) => c.status !== "suggested");
  if (!decided.length) return null;
  const open = decided.find((c) => c.id === openId) ?? null;
  return (
    <SettingGroup title="Event groups">
      {decided.map((c) => (
        <SettingRow key={c.id} id={`cluster-${c.id}`} label={c.name}>
          {c.status === "active" && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={c.pinned ? `Unpin ${c.name}` : `Pin ${c.name}`} aria-pressed={c.pinned}
                  onClick={() => void setLook(c.id, { ...lookOf(c), pinned: !c.pinned })}>
                  <Pin className={cn("h-4 w-4", c.pinned ? "fill-current text-purple-bright" : "text-muted-foreground")} aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{c.pinned ? "Unpin" : "Pin first"}</TooltipContent>
            </Tooltip>
          )}
          {c.status === "active" && <Button variant="ghost" onClick={() => setOpenId(c.id)}>Edit</Button>}
          <Switch id={`cluster-${c.id}`} aria-label={c.name} checked={c.status === "active"}
            onCheckedChange={(on) => void set(c.id, on ? "active" : "dismissed")} />
        </SettingRow>
      ))}
      {open && (
        <GroupLookDrawer cluster={open} topicId={topicId} swatches={swatches} feedColor={feedColor}
          onClose={() => setOpenId(null)} save={(look) => setLook(open.id, look)} />
      )}
    </SettingGroup>
  );
}

function GroupLookDrawer({ cluster, topicId, swatches, feedColor, onClose, save }: {
  cluster: EventCluster; topicId: string; swatches: string[]; feedColor: string | null;
  onClose: () => void; save: (look: ReturnType<typeof lookOf>) => Promise<boolean>;
}) {
  const qc = useQueryClient();
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"upload" | "make" | "reuse" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const look = lookOf(cluster);
  const fill = toCss(feedBrandPalette(cluster.accent_color ?? feedColor).light.fill);
  const art = groupArt(cluster);
  const library = useGroupLibrary(cluster.id).data ?? [];
  const reuse = async (storyId: string) => {
    setError(null);
    setBusy("reuse");
    const err = await reuseGroupPicture(cluster.id, storyId);
    setBusy(null);
    if (err) setError(err);
    await refreshClusters(qc, topicId);
  };

  const picture = async (upload?: File) => {
    setError(null);
    setBusy(upload ? "upload" : "make");
    let payload: { data: string; contentType: string } | undefined;
    if (upload) {
      const buf = new Uint8Array(await upload.arrayBuffer());
      let bin = "";
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      payload = { data: btoa(bin), contentType: upload.type };
    }
    const err = await saveGroupPicture(cluster.id, payload);
    setBusy(null);
    if (err) setError(err);
    await refreshClusters(qc, topicId);
  };

  return (
    <WorkspaceDrawer open onOpenChange={(o) => { if (!o) onClose(); }} title={cluster.name}>
      <div className="relative aspect-[2.2/1] overflow-hidden rounded-xl" style={{ background: fill }} aria-hidden="true">
        {art && "imageUrl" in art && <img src={art.imageUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />}
        {art && "category" in art && <EventCategoryIllustration category={art.category} color={fill} angled={false} className="absolute inset-0 h-full w-full" />}
      </div>

      <section className="space-y-3">
        <h3 className="text-sm font-medium">Picture</h3>
        <div className="grid grid-cols-4 gap-2">
          {CATEGORIES.map((k) => {
            const on = !cluster.art_image_url && art && "category" in art && art.category === k;
            return (
              <button key={k} type="button" aria-label={EVENT_CATEGORY_LABELS[k]} aria-pressed={Boolean(on)}
                onClick={() => void save({ ...look, art_category: k, art_image_url: null })}
                className={cn("h-14 overflow-hidden rounded-lg ring-offset-2 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-purple-bright", on && "ring-2 ring-purple-bright")}>
                <EventCategoryIllustration category={k} color={fill} angled={false} className="h-full w-full" />
              </button>
            );
          })}
        </div>
        {library.length > 0 && (
          <div className="grid grid-cols-4 gap-2">
            {library.map((p) => (
              <button key={p.storyId} type="button" aria-label={p.title} title={p.title} disabled={busy !== null}
                onClick={() => void reuse(p.storyId)}
                className="h-14 overflow-hidden rounded-lg ring-offset-2 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-purple-bright">
                <img src={p.imageUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void picture(f); }} />
          <Button variant="outline" disabled={busy !== null} onClick={() => file.current?.click()}>{busy === "upload" ? "Uploading" : "Upload"}</Button>
          <Button variant="outline" disabled={busy !== null} onClick={() => void picture()}>{busy === "make" ? "Making" : "Remake"}</Button>
        </div>
        {error && <InlineError message={error} />}
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-medium">Colour</h3>
        <div className="flex flex-wrap gap-2">
          {swatches.map((hex) => {
            const on = (cluster.accent_color ?? feedColor ?? "").toLowerCase() === hex.toLowerCase();
            return (
              <button key={hex} type="button" aria-label={hex} aria-pressed={on}
                onClick={() => void save({ ...look, accent_color: hex.toLowerCase() === (feedColor ?? "").toLowerCase() ? null : hex })}
                className={cn("h-11 w-11 rounded-full border border-border ring-offset-2 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-purple-bright", on && "ring-2 ring-purple-bright")}
                style={{ background: hex }} />
            );
          })}
        </div>
      </section>
    </WorkspaceDrawer>
  );
}
