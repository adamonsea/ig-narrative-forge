import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Loader2, Play, RefreshCw, RotateCcw } from "lucide-react";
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
import { SourceValueLine } from "./SourceValueLine";
import { SourceCheckLine } from "./SourceCheckLine";
import { checkLine } from "@/lib/sourceCheck";
import { isLowValue, medianCostPerKept } from "@/lib/sourceValue";
import { NewsSourcePanel, type NewsSourceSettings, type NewsSourceView } from "./NewsSourcePanel";

interface Rhythm { source_id: string; added_at: string | null; last_arrival_at: string | null; arrival_days: string[] | null; last7: number[] | null }

interface NewsCard { source: NewsSourceView; verdict: HealthVerdict; dots: number[]; gap: number | null; lastArrivalAt: string | null; name: string; health: HealthVerdict["health"] }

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
      return { source: { ...source, heal_state: stillBroken ? heal?.status ?? 'waiting' : undefined, heal_tried: stillBroken ? heal?.tried ?? undefined : undefined, heal_method: stillBroken ? heal?.method : undefined, heal_firecrawl: stillBroken ? heal?.firecrawl_used : undefined, heal_rss_url: stillBroken ? heal?.rss_url : undefined }, verdict, dots: r?.last7 ?? Array(7).fill(0), gap: typicalGapDays(arrivalDays), lastArrivalAt: r?.last_arrival_at ?? null, name: source.source_name, health: verdict.health };
    });
  }, [p.sources, rhythm, today, heals]);

  const activeNews = cards.filter((c) => c.source.is_active !== false).sort(attentionOrder);
  const archivedNews = cards.filter((c) => c.source.is_active === false).sort((a, b) => a.name.localeCompare(b.name));

  const deck = useEventSourcesDeck(p.topicId, p.eventsReloadKey, p.manual);
  const eventCards = deck.sources.map((s) => ({ ...s, health: s.verdict.health }));
  const activeEvents = eventCards.filter((s) => s.is_active !== false).sort(attentionOrder);
  const archivedEvents = eventCards.filter((s) => s.is_active === false).sort((a, b) => a.name.localeCompare(b.name));

  // Value is judged across the sources still switched on; archived ones no longer cost anything.
  const values = p.manual.sourceValues ?? [];
  const valueOf = (kind: "news" | "events", id: string) => values.find((v) => v.kind === kind && v.source_id === id);
  const liveIds = new Set([...activeNews.map((c) => `news:${c.source.id}`), ...activeEvents.map((s) => `events:${s.id}`)]);
  const median = medianCostPerKept(values.filter((v) => liveIds.has(`${v.kind}:${v.source_id}`)));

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
  const openedCheck = checkLine(openedValue?.first_check, { method: openedValue?.last_method, error: openedValue?.last_error, aiPages: openedValue?.last_ai_pages }, p.manual.now || Date.now());
  const newsOpen = opened && !opened.source.heal_state && openedCheck?.state === 'unreadable'
    ? { ...opened, source: { ...opened.source, heal_state: 'unreadable', heal_tried: openedValue?.first_check?.tried, heal_method: openedValue?.first_check?.method, heal_firecrawl: openedValue?.first_check?.firecrawlUsed, heal_rss_url: openedValue?.first_check?.rssUrl ?? undefined } }
    : opened;
  const eventOpen: EventSourceCardData | null = deck.sources.find((s) => s.id === openEvent) ?? null;
  const archivedCount = archivedNews.length + archivedEvents.length;

  return (
    <div className="space-y-8">
      <Shelf id="shelf-news" title="News">
        {activeNews.length === 0 ? (
          <p className="rounded-xl border border-dashed p-6 text-center text-base text-muted-foreground">
            {p.loading ? "Loading…" : "No news sources yet."}
          </p>
        ) : (
          <div className={GRID}>
            {activeNews.map((c) => {
              const value = valueOf("news", c.source.id);
              const check = checkLine(value?.first_check, { method: value?.last_method, error: value?.last_error, aiPages: value?.last_ai_pages }, p.manual.now || Date.now());
              const busy = p.gatheringId === c.source.id || (p.manual.view.phase === 'gathering' && p.manual.status?.source_kind !== 'events' && (!p.manual.status?.source_id || p.manual.status.source_id === c.source.id));
              return (
                <SourceCard key={c.source.id} name={c.name} domain={c.source.canonical_domain || hostOf(c.source.feed_url)} kind="news" lookout={isLookout(c.source.scraping_config, c.source.feed_url)}
                  health={c.health} healthLabel={c.verdict.label} dots={c.dots}
                  figures={periodFigures(periodOf.get(`news:${c.source.id}`), "Stories")} busy={busy}
                  footer={(check || value) && <>
                    {check && <SourceCheckLine line={check} />}
                    {value && check?.state !== 'checking' && <SourceValueLine value={value} low={isLowValue(value, median)} name={c.name}
                      onArchive={() => p.onArchive(c.source)} onRemove={() => p.onRemove(c.source)} />}
                  </>}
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
        {activeEvents.length === 0 ? (
          <p className="rounded-xl border border-dashed p-6 text-center text-base text-muted-foreground">No events sources yet.</p>
        ) : (
          <div className={GRID}>
            {activeEvents.map((s) => {
              const value = valueOf("events", s.id);
              const busy = deck.busy === s.id || (p.manual.view.phase === 'gathering' && p.manual.status?.source_kind === 'events' && p.manual.status.source_id === s.id);
              return (
                <SourceCard key={s.id} name={s.name} domain={host(s.url)} kind="events" health={s.health} healthLabel={s.verdict.label}
                  dots={s.dots} busy={busy}
                  footer={value && <SourceValueLine value={value} low={isLowValue(value, median)} name={s.name}
                    onArchive={() => deck.archive(s)} onRemove={() => { void deck.remove(s); }} />}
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
