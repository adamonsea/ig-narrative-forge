import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { londonToday, eventSourceKindLabel } from "@/lib/whatsOn";
import { attentionOrder, newsSourceHealth, typicalGapDays, type HealthVerdict } from "@/lib/sourceHealth";
import { EventSourcePanel, host, useEventSourcesDeck, type EventSourceCardData } from "@/components/events/EventSources";
import { SourceCard, SourceIcon, hostOf, type SourceFigure } from "./SourceCard";
import { isLookout } from "@/lib/lookout";
import type { ManualGather } from "@/hooks/useManualGather";
import { SourceGatherControl } from "./SourceGatherControl";
import { SourceStatusButton } from "./SourceStatusButton";
import { checkLine } from "@/lib/sourceCheck";
import { feedStatuses, gatherSummary, isPremium, needsALook, sourceStatus, statusKey, type SourceStatus, type SummaryPart } from "@/lib/sourceStatus";
import { settingsPath } from "@/lib/settingsSections";
import { useNavigate } from "@/lib/router-compat";
import { dur } from "@/lib/motion";
import type { SourceValue } from "@/lib/sourceValue";
import { NewsSourcePanel, type NewsSourceSettings, type NewsSourceView } from "./NewsSourcePanel";
import { SocialSourcesShelf } from "./SocialSourcesShelf";

interface Rhythm { source_id: string; added_at: string | null; last_arrival_at: string | null; arrival_days: string[] | null; last7: number[] | null }

interface NewsCard { source: NewsSourceView; verdict: HealthVerdict; dots: number[]; gap: number | null; lastArrivalAt: string | null; name: string; health: HealthVerdict["health"]; status: SourceStatus | null }

/** A source the status lookup has no row for still shows repeated failed reads. */
const bare = (kind: "news" | "events", id: string): SourceValue => ({ kind, source_id: id, kept: 0, credits: 0, quiet_reads: 0, last_new_at: null, listing: false, needs_review: true });
/** The card's fill follows its one status; a just-added source with nothing yet stays neutral. */
const toneOf = (status: SourceStatus | null, verdict: HealthVerdict): HealthVerdict["health"] => status?.tone ?? (verdict.health === "new" ? "new" : "healthy");

/** How long the gather summary stays before it fades. */
const SUMMARY_MS = 8000;
const FILTER_LABEL = { attention: "need a look", new: "brought something new", off_topic: "off-topic", cant_read: "can't read" } as const;
type Filter = { key: keyof typeof FILTER_LABEL; ids?: string[] };

/** One short line after a Gather; each part filters the list. It fades unless the pointer or focus is on it. */
function GatherSummaryLine({ stamp, lead, parts, onPick }: { stamp: string; lead: string | null; parts: SummaryPart[]; onPick: (p: SummaryPart) => void }) {
  const [phase, setPhase] = useState<"shown" | "fading" | "gone">("shown");
  const [held, setHeld] = useState(false);
  useEffect(() => { setPhase("shown"); }, [stamp]);
  useEffect(() => {
    if (held || phase === "gone") return;
    const id = window.setTimeout(() => setPhase(phase === "shown" ? "fading" : "gone"), phase === "shown" ? SUMMARY_MS : dur.reveal * 1000);
    return () => window.clearTimeout(id);
  }, [phase, held]);
  if (phase === "gone") return null;
  return (
    <p role="status" className={cn("flex flex-wrap items-center gap-x-2 text-base text-muted-foreground transition-opacity", phase === "fading" && !held && "opacity-0")}
      style={{ transitionDuration: `${dur.reveal}s` }}
      onMouseEnter={() => { setHeld(true); setPhase("shown"); }} onMouseLeave={() => setHeld(false)}
      onFocus={() => { setHeld(true); setPhase("shown"); }} onBlur={() => setHeld(false)}>
      {lead && <span>{lead}</span>}
      {parts.map((part, i) => (
        <span key={part.key} className="inline-flex items-center gap-x-2">
          {(i > 0 || lead) && <span aria-hidden="true">·</span>}
          <button type="button" onClick={() => onPick(part)}
            className="relative rounded font-medium text-foreground underline-offset-2 after:absolute after:-inset-x-1 after:-inset-y-3 after:content-[''] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {part.text}
          </button>
        </span>
      ))}
    </p>
  );
}

export interface SourceShelvesProps {
  topicId: string;
  sources: NewsSourceView[];
  loading: boolean;
  eventsReloadKey: number;
  gatheringId: string | null;
  manual: ManualGather;
  gatherFeedback?: { sourceId?: string; ok: boolean; message: string } | null;
  onRefresh?: () => void;
  testingId: string | null;
  onGather: (s: NewsSourceView) => Promise<unknown> | void;
  onArchive: (s: NewsSourceView) => Promise<void> | void;
  onRestore: (s: NewsSourceView) => Promise<void> | void;
  onRemove: (s: NewsSourceView) => Promise<void> | void;
  onSave: (s: NewsSourceView, settings: NewsSourceSettings) => Promise<void> | void;
  onTest: (s: NewsSourceView) => void;
  onBackfill: (s: NewsSourceView, days: number) => Promise<void> | void;
  reviewSource?: { id: string; kind: "news" | "events" } | undefined;
  onReviewClose?: (() => void) | undefined;
  addedChannel?: { name: string; platform: 'youtube' | 'bluesky' } | null;
}

function Shelf({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-3">
      <h3 id={id} className="text-lg font-semibold">{title}</h3>
      {children}
    </section>
  );
}

const GRID = "grid gap-3 sm:grid-cols-2 xl:grid-cols-3";

interface Periods { kind: "news" | "events"; source_id: string; w: number; m: number; y: number }

const periodFigures = (p: Periods | undefined, thing: string): SourceFigure[] => [
  { key: "w", label: "W", tip: `${thing} in the feed, last 7 days`, value: p?.w ?? 0 },
  { key: "m", label: "M", tip: `${thing} in the feed, last 30 days`, value: p?.m ?? 0 },
  { key: "y", label: "Y", tip: `${thing} in the feed, last 12 months`, value: p?.y ?? 0 },
];

/**
 * The Sources tab as two shelves of cards (News, Events), sources needing a look pinned first,
 * and one Archived fold. Card fronts stay quiet; everything else is in the side panel.
 */
export function SourceShelves(p: SourceShelvesProps) {
  const today = londonToday();
  const scrapedKey = p.sources.map((s) => `${s.id}:${s.last_scraped_at ?? ""}`).join("|");
  const { data: rhythm } = useQuery({
    queryKey: ["source-rhythm", p.topicId, scrapedKey],
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)("get_topic_source_rhythm", { p_topic_id: p.topicId });
      if (error) throw error;
      return (data ?? []) as Rhythm[];
    },
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });

  const { data: periods } = useQuery({
    queryKey: ["source-periods", p.topicId, scrapedKey, p.eventsReloadKey],
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)("get_topic_source_periods", { p_topic_id: p.topicId });
      if (error) throw error;
      return (data ?? []) as Periods[];
    },
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });
  const periodOf = useMemo(() => new Map((periods ?? []).map((r) => [`${r.kind}:${r.source_id}`, r])), [periods]);
  const { data: heals } = useQuery({
    queryKey: ['source-repairs', p.topicId, scrapedKey],
    queryFn: async () => {
      const { data, error } = await supabase.from('source_heal_attempts').select('source_id,status,method,tried,firecrawl_used,rss_url,created_at').eq('topic_id', p.topicId).order('created_at', { ascending: false }).limit(200);
      if (error) throw error;
      return data;
    }, staleTime: 60_000,
  });

  const now = p.manual.now || Date.now();
  const values = useMemo(() => p.manual.sourceValues ?? [], [p.manual.sourceValues]);
  const valueOf = (kind: "news" | "events", id: string) => values.find((v) => v.kind === kind && v.source_id === id);
  const statuses = useMemo(() => feedStatuses(values, now), [values, now]);
  const statusFor = (kind: "news" | "events", id: string, failing: boolean): SourceStatus | null =>
    statuses.get(statusKey(kind, id)) ?? (failing ? sourceStatus(bare(kind, id), null, now) : null);

  const cards = useMemo(() => {
    const byId = new Map((rhythm ?? []).map((r) => [r.source_id, r]));
    return p.sources.map<NewsCard>((source) => {
      const r = byId.get(source.id);
      const arrivalDays = r?.arrival_days ?? [];
      const verdict = newsSourceHealth({
        consecutiveFailures: source.consecutive_failures,
        lastError: source.last_failure_reason ?? source.last_error ?? null,
        arrivalDays,
        lastArrivalAt: r?.last_arrival_at ?? null,
        addedAt: r?.added_at ?? null,
        today,
      });
      const heal = heals?.find((h) => h.source_id === source.id);
      const stillBroken = verdict.health === 'failing' && (!r?.last_arrival_at || !heal || Date.parse(r.last_arrival_at) < Date.parse(heal.created_at));
      return { source: { ...source, heal_state: stillBroken ? heal?.status ?? 'waiting' : undefined, heal_tried: stillBroken ? heal?.tried ?? undefined : undefined, heal_method: stillBroken ? heal?.method : undefined, heal_firecrawl: stillBroken ? heal?.firecrawl_used : undefined, heal_rss_url: stillBroken ? heal?.rss_url : undefined }, verdict, dots: r?.last7 ?? Array(7).fill(0), gap: typicalGapDays(arrivalDays), lastArrivalAt: r?.last_arrival_at ?? null, name: source.source_name, ...(() => { const status = statusFor("news", source.id, verdict.health === "failing"); return { status, health: toneOf(status, verdict) }; })() };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.sources, rhythm, today, heals, statuses]);

  const activeNews = cards.filter((c) => c.source.is_active !== false).sort(attentionOrder);
  const archivedNews = cards.filter((c) => c.source.is_active === false).sort((a, b) => a.name.localeCompare(b.name));

  const deck = useEventSourcesDeck(p.topicId, p.eventsReloadKey, p.manual);
  const eventCards = deck.sources.map((s) => { const status = statusFor("events", s.id, s.verdict.health === "failing"); return { ...s, status, health: toneOf(status, s.verdict) }; });
  const activeEvents = eventCards.filter((s) => s.is_active !== false).sort(attentionOrder);
  const archivedEvents = eventCards.filter((s) => s.is_active === false).sort((a, b) => a.name.localeCompare(b.name));

  // One filter at a time: the Desk's "need a look" link, or a part of the gather summary.
  const navigate = useNavigate();
  const [filter, setFilter] = useState<Filter | null>(() =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("sources") === "attention" ? { key: "attention" } : null);
  const passes = (kind: "news" | "events", id: string, status: SourceStatus | null) =>
    !filter || (filter.key === "attention" ? needsALook(status) : kind === "news" && !!filter.ids?.includes(id));
  const shownNews = activeNews.filter((c) => passes("news", c.source.id, c.status));
  const shownEvents = activeEvents.filter((s) => passes("events", s.id, s.status));
  const adjustTopics = () => { const slug = window.location.pathname.match(/\/topic\/([^/]+)/)?.[1]; if (slug) navigate(settingsPath(slug, "coverage")); };

  const gs = p.manual.status;
  const justGathered = gs?.status === "done" && gs.source_kind !== "events" && !!gs.finished_at && now - Date.parse(gs.finished_at) < 60_000;
  const summary = justGathered ? gatherSummary(values, gs?.requested_at) : null;

  const [openNews, setOpenNews] = useState<string | null>(null);
  const [openEvent, setOpenEvent] = useState<string | null>(null);
  const reviewId = p.reviewSource?.id ?? null;
  const reviewKind = p.reviewSource?.kind ?? null;

  useEffect(() => {
    setOpenNews(null);
    setOpenEvent(null);
  }, [p.topicId]);

  useEffect(() => {
    if (reviewKind === "news" && reviewId && cards.some((c) => c.source.id === reviewId)) {
      setOpenEvent(null);
      setOpenNews(reviewId);
    }
  }, [reviewId, reviewKind, cards]);

  useEffect(() => {
    if (reviewKind === "events" && reviewId && deck.sources.some((s) => s.id === reviewId)) {
      setOpenNews(null);
      setOpenEvent(reviewId);
    }
  }, [reviewId, reviewKind, deck.sources]);

  const closeNews = () => { setOpenNews(null); p.onReviewClose?.(); };
  const closeEvent = () => { setOpenEvent(null); p.onReviewClose?.(); };
  const opened = cards.find((c) => c.source.id === openNews) ?? null;
  // A new source that can't be read gets the same help as a broken one, from its first check.
  const openedValue = opened ? valueOf("news", opened.source.id) : undefined;
  const openedCheck = checkLine(openedValue?.first_check, { method: openedValue?.last_method, error: openedValue?.last_error, aiPages: openedValue?.last_ai_pages }, now);
  const newsOpen = opened && !opened.source.heal_state && openedCheck?.state === 'unreadable'
    ? { ...opened, source: { ...opened.source, heal_state: 'unreadable', heal_tried: openedValue?.first_check?.tried, heal_method: openedValue?.first_check?.method, heal_firecrawl: openedValue?.first_check?.firecrawlUsed, heal_rss_url: openedValue?.first_check?.rssUrl ?? undefined } }
    : opened;
  const eventOpen: EventSourceCardData | null = deck.sources.find((s) => s.id === openEvent) ?? null;
  const archivedCount = archivedNews.length + archivedEvents.length;

  return (
    <div className="space-y-8">
      {(summary || filter) && (
        <div className="space-y-2">
          {summary && gs?.finished_at && <GatherSummaryLine stamp={gs.finished_at} lead={summary.lead} parts={summary.parts} onPick={(part) => setFilter({ key: part.key, ids: part.ids })} />}
          {filter && (
            <p className="flex flex-wrap items-center gap-3 text-base">
              <span>Showing: {FILTER_LABEL[filter.key]}</span>
              <Button type="button" size="sm" variant="outline" className="min-h-11 text-base" onClick={() => setFilter(null)}>Show all</Button>
            </p>
          )}
        </div>
      )}
      <Shelf id="shelf-news" title="News">
        {shownNews.length === 0 ? (
          <p className="rounded-xl border border-dashed p-6 text-center text-base text-muted-foreground">
            {p.loading ? "Loading…" : filter ? "None." : "No news sources yet."}
          </p>
        ) : (
          <div className={GRID}>
            {shownNews.map((c) => {
              const value = valueOf("news", c.source.id);
              const busy = p.gatheringId === c.source.id || (p.manual.view.phase === 'gathering' && p.manual.status?.source_kind !== 'events' && (!p.manual.status?.source_id || p.manual.status.source_id === c.source.id));
              return (
                <SourceCard key={c.source.id} name={c.name} domain={c.source.canonical_domain || hostOf(c.source.feed_url)} kind="news" lookout={isLookout(c.source.scraping_config, c.source.feed_url)}
                  health={c.health} dots={c.dots} premium={!!value && isPremium(value)}
                  status={<SourceStatusButton status={c.status} name={c.name} onAlternative={() => setOpenNews(c.source.id)}
                    onArchive={() => p.onArchive(c.source)} onAdjust={adjustTopics} />}
                  figures={periodFigures(periodOf.get(`news:${c.source.id}`), "Stories")} busy={busy}
                  onOpen={() => setOpenNews(c.source.id)}
                  action={
                    <SourceGatherControl manual={p.manual} sourceId={c.source.id} name={c.name}
                      lastGatheredAt={c.source.last_scraped_at ?? null} disabled={!c.source.feed_url} showTimes={false}
                      onGather={() => p.onGather(c.source)} />
                  } />
              );
            })}
          </div>
        )}
      </Shelf>

      <Shelf id="shelf-events" title="Events">
        {shownEvents.length === 0 ? (
          <p className="rounded-xl border border-dashed p-6 text-center text-base text-muted-foreground">{filter ? "None." : "No events sources yet."}</p>
        ) : (
          <div className={GRID}>
            {shownEvents.map((s) => {
              const busy = deck.busy === s.id || (p.manual.view.phase === 'gathering' && p.manual.status?.source_kind === 'events' && p.manual.status.source_id === s.id);
              return (
                <SourceCard key={s.id} name={s.name} domain={host(s.url)} kind="events" health={s.health}
                  dots={s.dots} busy={busy}
                  status={<SourceStatusButton status={s.status} name={s.name} onAlternative={() => setOpenEvent(s.id)} onArchive={() => deck.archive(s)} />}
                  figures={[{ key: "c", label: "C", tip: "Coming up in the feed now", value: s.upcoming }, ...periodFigures(periodOf.get(`events:${s.id}`), "Events")]} onOpen={() => setOpenEvent(s.id)}
                  action={
                    <SourceGatherControl manual={p.manual} sourceId={s.id} kind="events" name={s.name}
                      lastGatheredAt={s.last_checked_at} showTimes={false} onGather={() => deck.gather(s)} />
                  } />
              );
            })}
          </div>
        )}
      </Shelf>

      <SocialSourcesShelf topicId={p.topicId} addedChannel={p.addedChannel?.platform === 'youtube' ? p.addedChannel.name : null} />
      <SocialSourcesShelf topicId={p.topicId} platform="bluesky" addedChannel={p.addedChannel?.platform === 'bluesky' ? p.addedChannel.name : null} />

      {archivedCount > 0 && (
        <Collapsible>
          <CollapsibleTrigger className="group flex items-center gap-2 rounded text-base font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <ChevronDown className="h-4 w-4 transition-transform group-data-[state=open]:rotate-180" aria-hidden="true" />
            Archived ({archivedCount})
          </CollapsibleTrigger>
          <CollapsibleContent className="mt-3">
            <ul className="divide-y divide-border rounded-xl border border-border bg-muted/30">
              {archivedNews.map((c) => (
                <ArchivedRow key={c.source.id} name={c.name} domain={c.source.canonical_domain || hostOf(c.source.feed_url)} kind="news" label="News"
                  onOpen={() => setOpenNews(c.source.id)} onRestore={() => p.onRestore(c.source)} />
              ))}
              {archivedEvents.map((s) => (
                <ArchivedRow key={s.id} name={s.name} domain={host(s.url)} kind="events" label={eventSourceKindLabel(s.kind)}
                  onOpen={() => setOpenEvent(s.id)} onRestore={() => deck.restore(s)} />
              ))}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      )}

      <NewsSourcePanel
        topicId={p.topicId}
        manual={p.manual}
        source={newsOpen?.source ?? null} verdict={newsOpen?.verdict ?? null} dots={newsOpen?.dots ?? []} gap={newsOpen?.gap ?? null}
        lastArrivalAt={newsOpen?.lastArrivalAt ?? null}
        gathering={Boolean(newsOpen && p.gatheringId === newsOpen.source.id)} testing={Boolean(newsOpen && p.testingId === newsOpen.source.id)}
        gatherFeedback={newsOpen && p.gatherFeedback?.sourceId === newsOpen.source.id ? p.gatherFeedback : null}
        onRefresh={p.onRefresh}
        onClose={closeNews}
        onGather={() => newsOpen && p.onGather(newsOpen.source)}
        onBackfill={(days) => { if (newsOpen) { p.onBackfill(newsOpen.source, days); setOpenNews(null); } }}
        onArchive={() => newsOpen && p.onArchive(newsOpen.source)}
        onRestore={() => newsOpen && p.onRestore(newsOpen.source)}
        onRemove={async () => { if (newsOpen) { await p.onRemove(newsOpen.source); } }}
        onSave={(settings) => newsOpen ? p.onSave(newsOpen.source, settings) : undefined}
        onTest={() => newsOpen && p.onTest(newsOpen.source)}
      />
      <EventSourcePanel source={eventOpen} deck={deck} onClose={closeEvent} />
    </div>
  );
}

function ArchivedRow({ name, domain, kind, label, onOpen, onRestore }: { name: string; domain: string; kind: "news" | "events"; label: string; onOpen: () => void; onRestore: () => void }) {
  return (
    <li className="flex items-center gap-3 p-3">
      <SourceIcon domain={domain} kind={kind} />
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span className="block truncate text-base font-medium text-muted-foreground hover:text-foreground hover:underline">{name}</span>
        <span className="block truncate text-sm text-muted-foreground">{label} · {domain}</span>
      </button>
      <Button size="sm" variant="outline" onClick={onRestore}><RotateCcw className="mr-2 h-4 w-4" aria-hidden="true" />Restore</Button>
    </li>
  );
}
