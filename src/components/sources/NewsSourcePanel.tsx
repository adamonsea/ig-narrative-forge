import type { ManualGather } from '@/hooks/useManualGather';
import { SourceGatherControl } from './SourceGatherControl';
import { useEffect, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { Archive, ExternalLink, Loader2, Play, RotateCcw, Trash2, Wifi } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { rhythmSentence, type HealthVerdict } from "@/lib/sourceHealth";
import { SourceDots } from "./SourceDots";
import { SourceIcon } from "./SourceCard";
import { useTrustGuard } from "@/hooks/useTrustGuard";
import { isLookout } from "@/lib/lookout";
import { FEATURES } from "@/lib/featureFlags";
import { Figure, BackfillFold, HealthLine, InfoTip, PanelSection } from "./SourcePanelParts";
import { SourceCannotRead } from './SourceCannotRead';
import { InlineError } from '@/components/ui/editorial';

export interface NewsSourceView {
  id: string;
  source_name: string;
  feed_url: string | null;
  canonical_domain: string | null;
  is_active: boolean | null;
  last_scraped_at: string | null;
  consecutive_failures?: number | undefined;
  last_failure_reason?: string | null | undefined;
  last_error?: string | null | undefined;
  stories_published_7d?: number | undefined;
  stories_published_total?: number | undefined;
  scraping_config?: any | undefined;
  is_own?: boolean | undefined;
  own_mode?: 'as_written' | 'summarise' | undefined;
  heal_state?: string | undefined;
  heal_tried?: string[] | undefined;
  heal_method?: string | null | undefined;
  heal_firecrawl?: boolean | undefined;
  heal_rss_url?: string | null | undefined;
}

export interface NewsSourceSettings { feed_url: string; trust: boolean; trustDays: number; lookout: boolean; own?: boolean | undefined; ownMode?: 'as_written' | 'summarise' | undefined }

/** Everything about one news source, in the same right-hand panel the Desk uses for stories. */
export function NewsSourcePanel({
  topicId, source, verdict, dots, gap, lastArrivalAt, gathering, testing, onClose, onGather, onBackfill, onArchive, onRestore, onRemove, onSave, onTest, gatherFeedback, onRefresh, manual,
}: {
  topicId?: string | undefined; source: NewsSourceView | null; verdict: HealthVerdict | null; dots: number[]; gap: number | null; lastArrivalAt: string | null;
  manual?: ManualGather;
  gathering: boolean; testing: boolean; onClose: () => void; onGather: () => void; onBackfill: (days: number) => Promise<void> | void;
  onArchive: () => void; onRestore: () => void; onRemove: () => void; onSave: (s: NewsSourceSettings) => Promise<void> | void; onTest: () => void;
  gatherFeedback?: { ok: boolean; message: string } | null;
  onRefresh?: (() => void) | undefined;
}) {
  const [url, setUrl] = useState("");
  const [trust, setTrust] = useState(false);
  const [trustDays, setTrustDays] = useState(1);
  const [lookout, setLookout] = useState(false);
  const [saving, setSaving] = useState(false);
  const [own, setOwn] = useState(false);
  const [ownMode, setOwnMode] = useState<'as_written' | 'summarise'>('as_written');
  const trustCheck = useTrustGuard(topicId);
  const broad = Boolean(source) && trustCheck({ url: source?.feed_url || source?.canonical_domain || "", name: source?.source_name ?? "", isOwn: FEATURES.ownContent && own }) === "broad";

  useEffect(() => {
    setUrl(source?.feed_url ?? "");
    setTrust(Boolean(source?.scraping_config?.trust_content_relevance));
    setTrustDays(Number(source?.scraping_config?.trusted_max_age_days) || 1);
    setLookout(isLookout(source?.scraping_config, source?.feed_url));
    setOwn(Boolean(source?.is_own));
    setOwnMode(source?.own_mode === 'summarise' ? 'summarise' : 'as_written');
  }, [source?.id, source?.feed_url, source?.scraping_config, source?.is_own, source?.own_mode]);

  const gathered7d = dots.reduce((a, b) => a + b, 0);
  const published7d = source?.stories_published_7d ?? 0;
  const changed = source && (url.trim() !== (source.feed_url ?? "") || trust !== Boolean(source.scraping_config?.trust_content_relevance)
    || lookout !== isLookout(source.scraping_config, source.feed_url)
    || (trust && trustDays !== (Number(source.scraping_config?.trusted_max_age_days) || 1))
    || (FEATURES.ownContent && (own !== Boolean(source.is_own) || (own && ownMode !== (source.own_mode ?? 'as_written')))));
  const archived = source?.is_active === false;

  return (
    <Sheet open={Boolean(source)} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent side="panel" onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }} className="flex w-full flex-col gap-0 overflow-y-auto p-0 sm:max-w-xl">
        {source && verdict && (
          <>
            <SheetHeader className="space-y-4 p-6 pr-12 text-left">
              <div className="flex items-center gap-3">
                <SourceIcon domain={source.canonical_domain || ""} size="lg" />
                <div className="min-w-0">
                  <SheetTitle className="truncate text-2xl font-semibold leading-snug">{source.source_name}</SheetTitle>
                  <SheetDescription asChild>
                    <p className="truncate text-sm text-muted-foreground">
                      {source.feed_url ? (
                        <a href={source.feed_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-foreground hover:underline">
                          {source.canonical_domain || source.feed_url}<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      ) : source.canonical_domain}
                    </p>
                  </SheetDescription>
                </div>
              </div>
              {archived ? <p className="rounded-lg bg-muted p-3 text-base">Archived. Nothing is gathered from here until you restore it.</p> : <HealthLine verdict={verdict} />}
              <div className="flex flex-wrap gap-2">
                {archived ? (
                  <Button onClick={onRestore}><RotateCcw className="mr-2 h-4 w-4" aria-hidden="true" />Restore</Button>
                ) : manual ? (
                  <SourceGatherControl manual={manual} sourceId={source.id} name={source.source_name}
                    lastGatheredAt={source.last_scraped_at ?? null} disabled={!source.feed_url} onGather={onGather} />
                ) : (
                  <Button onClick={onGather} disabled={gathering || !source.feed_url}>
                    {gathering ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Play className="mr-2 h-4 w-4" aria-hidden="true" />}
                    {gathering ? "Gathering…" : "Gather now"}
                  </Button>
                )}
                {!archived && verdict.health === "failing" && source.feed_url && (
                  <Button variant="outline" asChild>
                    <a href={source.feed_url} target="_blank" rel="noopener noreferrer"><ExternalLink className="mr-2 h-4 w-4" aria-hidden="true" />Open page</a>
                  </Button>
                )}
                {!archived && verdict.health === "failing" && (Number(source.consecutive_failures) || 0) > 0 && (
                  <Button variant="outline" onClick={onTest} disabled={testing}>
                    {testing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Wifi className="mr-2 h-4 w-4" aria-hidden="true" />}Test the link
                  </Button>
                )}
              </div>
              {gatherFeedback && !gathering && (gatherFeedback.ok ? (
                <p role="status" className="text-sm text-muted-foreground">{gatherFeedback.message}</p>
              ) : <InlineError message={gatherFeedback.message} {...(onRefresh ? { actionLabel: 'Refresh', onAction: onRefresh } : {})} />)}
            </SheetHeader>

            {!archived && topicId && ['unreadable', 'failed', 'partial'].includes(source.heal_state ?? '') && (
              <PanelSection title="Source help">
                <SourceCannotRead
                  site={source.source_name}
                  topicId={topicId}
                  rssUrl={source.heal_rss_url}
                  tried={source.heal_tried}
                  method={source.heal_method}
                  firecrawlUsed={source.heal_firecrawl}
                  onRss={(nextUrl) => { setUrl(nextUrl); document.getElementById('source-link')?.focus(); }}
                  onEditLink={() => document.getElementById('source-link')?.focus()}
                />
              </PanelSection>
            )}
            {!archived && source.heal_state === 'waiting' && <p className="px-6 pb-6 text-base text-muted-foreground">We're checking other ways to read this site.</p>}

            <PanelSection title="Last 7 days">
              <SourceDots counts={dots} size="lg" />
              <div className="grid grid-cols-3 gap-2">
                <Figure value={gathered7d} label="came in" />
                <Figure value={published7d} label="in the feed" />
                <Figure value={gathered7d ? `${Math.round((published7d / gathered7d) * 100)}%` : "–"} label="made it" />
              </div>
              <ul className="space-y-1 text-base text-muted-foreground">
                {rhythmSentence(gap) && <li>{rhythmSentence(gap)}</li>}
                <li>Last arrival: {lastArrivalAt ? formatDistanceToNow(new Date(lastArrivalAt), { addSuffix: true }) : "nothing yet"}</li>
                <li>Last checked: {source.last_scraped_at ? formatDistanceToNow(new Date(source.last_scraped_at), { addSuffix: true }) : "not yet"}</li>
                {typeof source.stories_published_total === "number" && <li>{source.stories_published_total} stories in the feed so far</li>}
              </ul>
            </PanelSection>

            <PanelSection title="Settings">
              <div className="space-y-2">
                <Label htmlFor="source-link" className="text-sm text-muted-foreground">Link</Label>
                <Input id="source-link" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/feed" />
              </div>
              <div className="flex items-start gap-3">
                <Checkbox id="source-trust" checked={trust} disabled={broad && !trust} onCheckedChange={(c) => setTrust(c === true && !broad)} className="mt-0.5" />
                <Label htmlFor="source-trust" className="text-base font-normal leading-snug">Trust everything</Label>
                <InfoTip label="About trust everything">Skips the relevance check. Keep the time window short.</InfoTip>
              </div>
              {broad && <p className="text-sm text-muted-foreground">Broad site — keyword filtering recommended</p>}
              {FEATURES.ownContent && (
                <>
                  <div className="flex items-start gap-3">
                    <Checkbox id="source-own" checked={own} onCheckedChange={(c) => setOwn(c === true)} className="mt-0.5" />
                    <Label htmlFor="source-own" className="text-base font-normal leading-snug">Own</Label>
                    <InfoTip label="About Own">Your own site. Only articles under this link come in, and you approve each one.</InfoTip>
                  </div>
                  {own && (
                    <Select value={ownMode} onValueChange={(v) => setOwnMode(v === 'summarise' ? 'summarise' : 'as_written')}>
                      <SelectTrigger aria-label="Own articles"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="as_written">Publish as written</SelectItem>
                        <SelectItem value="summarise">Summarise</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                </>
              )}
              <div className="flex items-start gap-3">
                <Checkbox id="source-lookout" checked={lookout} onCheckedChange={(c) => setLookout(c === true)} className="mt-0.5" />
                <Label htmlFor="source-lookout" className="text-base font-normal leading-snug">Lookout</Label>
              </div>
              {trust && (
                <Select value={String(trustDays)} onValueChange={(v) => setTrustDays(Number(v))}>
                  <SelectTrigger aria-label="Time window"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">Last 24 hours</SelectItem>
                    <SelectItem value="2">Last 48 hours</SelectItem>
                    <SelectItem value="3">Last 3 days</SelectItem>
                    <SelectItem value="7">Last 7 days</SelectItem>
                  </SelectContent>
                </Select>
              )}
              <Button variant="outline" disabled={!changed || !url.trim() || saving}
                onClick={async () => { setSaving(true); try { await onSave({ feed_url: url.trim(), trust, trustDays, lookout, ...(FEATURES.ownContent ? { own, ownMode } : {}) }); } finally { setSaving(false); } }}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}Save changes
              </Button>
            </PanelSection>

            <PanelSection title="More">
              <div className="flex flex-wrap gap-2">
                {!archived && <BackfillFold onRun={onBackfill} />}
                {!archived && <Button variant="outline" onClick={onArchive}><Archive className="mr-2 h-4 w-4" aria-hidden="true" />Archive</Button>}
                <Button variant="ghost" className="text-muted-foreground hover:text-destructive" onClick={onRemove}><Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />Remove from this feed</Button>
              </div>
            </PanelSection>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
