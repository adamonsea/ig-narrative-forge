import { useEffect, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { storiesLine } from '@/lib/feedSetup';

interface StoryCard { id: string; title: string; source?: string | undefined; image?: string | null | undefined }
interface EventCard { id: string; title: string; start_date: string }
export interface BuildEventSource { url: string; name: string; kind: string }

interface FeedBuildProgressProps {
  topicId: string;
  topicName: string;
  /** The feed's own colour. */
  colour: string;
  sourceIds: string[];
  eventSources: BuildEventSource[];
  /** Shown when only some of the chosen sources could be connected. */
  connectedNote?: string | undefined;
  /** A private demo: the button opens the demo page instead of the public feed. */
  isPrivate?: boolean | undefined;
  onSeeFeed: () => void;
  onOpenDesk: () => void;
}

type Stage = 'connecting' | 'events' | 'writing' | 'live';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const DOT_GAP_MS = 260;
const BUILD_WAIT_MS = 90000;

/** The build moment: a phone preview of the owner's feed assembling from real data. */
export const FeedBuildProgress = ({ topicId, topicName, colour, sourceIds, eventSources, connectedNote, isPrivate = false, onSeeFeed, onOpenDesk }: FeedBuildProgressProps) => {
  const total = sourceIds.length + eventSources.length;
  const [lit, setLit] = useState<boolean[]>(() => Array(total).fill(false));
  const [stage, setStage] = useState<Stage>('connecting');
  const [stories, setStories] = useState<StoryCard[]>([]);
  const [events, setEvents] = useState<EventCard[]>([]);
  const started = useRef(false);
  const [buildNotice, setBuildNotice] = useState<string | null>(null);
  const hasEvents = eventSources.length > 0;
  // How many of the chosen news sources have stories in this feed, once the build ends.
  const [withStories, setWithStories] = useState<number | null>(null);

  const light = (i: number) => setLit((prev) => prev.map((v, j) => (j === i ? true : v)));

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    let stopped = false;
    let eventTimer: ReturnType<typeof setInterval> | null = null;
    const deadline = setTimeout(() => {
      stopped = true;
      if (eventTimer) clearInterval(eventTimer);
      setBuildNotice('Your feed is set up. Check the first arrivals on the Desk.');
      setStage('live');
    }, BUILD_WAIT_MS);
    const today = new Date().toISOString().slice(0, 10);

    const pollEvents = async () => {
      const { data } = await supabase
        .from('events')
        .select('id, title, start_date')
        .eq('topic_id', topicId)
        .neq('status', 'excluded')
        .gte('start_date', today)
        .order('start_date', { ascending: true })
        .limit(6);
      if (!stopped && data?.length) setEvents((prev) => [...prev, ...(data as EventCard[]).filter((e) => !prev.some((p) => p.id === e.id))]);
    };

    const pollStories = async () => {
      const { data } = (await supabase
        .from('stories')
        .select('id, title, cover_illustration_url, topic_articles!inner(topic_id, content_sources(source_name))')
        .eq('topic_articles.topic_id', topicId)
        .order('created_at', { ascending: true })
        .limit(5)) as { data: any[] | null };
      if (stopped || !data?.length) return 0;
      setStories((prev) => {
        const fresh = data
          .filter((s) => !prev.some((p) => p.id === s.id))
          .map((s) => ({ id: s.id, title: s.title, image: s.cover_illustration_url, source: s.topic_articles?.content_sources?.source_name }));
        return [...fresh.reverse(), ...prev];
      });
      return data.length;
    };

    const run = async () => {
      // News sources connect one by one; event sources are read in parallel
      const eventSaves = eventSources.map((s, i) =>
        supabase.functions
          .invoke('scrape-whats-on', { body: { action: 'save', topicId, url: s.url, name: s.name, kind: s.kind } })
          .then(({ data }) => { if (data?.success) light(sourceIds.length + i); })
          .catch(() => undefined),
      );
      for (let i = 0; i < sourceIds.length && !stopped; i++) {
        try {
          await supabase.rpc('add_source_to_topic', { p_topic_id: topicId, p_source_id: sourceIds[i]!, p_source_config: {} });
        } catch (e) {
          console.warn('Source link error (may already exist):', e);
        }
        light(i);
        await wait(DOT_GAP_MS);
      }

      if (stopped) return;
      eventTimer = hasEvents ? setInterval(() => { if (!stopped) void pollEvents(); }, 2000) : null;
      if (hasEvents) {
        setStage('events');
        await Promise.race([Promise.all(eventSaves), wait(25000)]);
        await pollEvents();
      }

      if (stopped) return;
      if (sourceIds.length > 0) {
        setStage('writing');
        try {
          const { data, error } = await supabase.functions.invoke('universal-topic-scraper', { body: { topicId, mode: 'full' } });
          if (error || data?.error || data?.success === false) throw error || new Error('Gather failed');
        } catch (e) {
          console.warn('Scraper invocation error:', e);
          if (!stopped) setBuildNotice('Gathering could not finish. Open the Desk to check and retry.');
          return;
        }
        if (stopped) return;
        let articleCount = 0;
        for (let i = 0; i < 20 && !stopped; i++) {
          await wait(2000);
          const { count } = await supabase.from('topic_articles').select('id', { count: 'exact', head: true }).eq('topic_id', topicId);
          articleCount = count || 0;
          if (articleCount >= 3) break;
        }
        if (articleCount > 0 && !stopped) {
          try {
            const { data, error } = await supabase.functions.invoke('auto-simplify-queue', { body: { topicId, limit: 5 } });
            if (error || data?.error || data?.success === false) throw error || new Error('Writing failed');
          } catch (e) {
            console.warn('Auto-simplify error:', e);
            if (!stopped) setBuildNotice('The first stories could not be prepared. Open the Desk to check and retry.');
            return;
          }
          for (let i = 0; i < 10 && !stopped; i++) {
            await wait(2000);
            if ((await pollStories()) >= 3) break;
          }
        }
      }
      if (eventTimer) clearInterval(eventTimer);
      if (hasEvents) await pollEvents();
      if (!stopped) setStage('live');
    };
    void run().catch((error) => {
      console.warn('Feed setup preview error:', error);
      if (!stopped) setBuildNotice('The preview could not finish. Open the Desk to check your feed.');
    }).finally(() => {
      clearTimeout(deadline);
      if (eventTimer) clearInterval(eventTimer);
      if (!stopped) setStage('live');
    });
    return () => {
      stopped = true;
      clearTimeout(deadline);
      if (eventTimer) clearInterval(eventTimer);
      started.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (stage !== 'live' || sourceIds.length === 0) return;
    let off = false;
    void (async () => {
      try {
        const { data, error } = await supabase.from('topic_articles').select('source_id')
          .eq('topic_id', topicId).in('source_id', sourceIds).limit(1000);
        if (off || error || !data) return;
        setWithStories(new Set((data as { source_id: string | null }[]).map((r) => r.source_id).filter(Boolean)).size);
      } catch { /* the line is left out rather than guessed */ }
    })();
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);
  const result = withStories === null ? null : storiesLine(withStories, sourceIds.length);

  const status =
    stage === 'connecting' ? `Connecting ${total} source${total === 1 ? '' : 's'}`
    : stage === 'events' ? 'Finding what’s on'
    : stage === 'writing' ? 'Writing your first stories'
    : 'Your feed is set up';
  const live = stage === 'live';
  const tint = `color-mix(in srgb, ${colour} 16%, hsl(var(--background)))`;

  return (
    <div className="flex flex-col items-center gap-6 py-2">
      <div className="flex w-full flex-col items-center gap-3">
        <p className="text-center text-base text-muted-foreground" aria-live="polite">{buildNotice || status}</p>
        {result && <p className="text-center text-base" aria-live="polite">{result}</p>}
        <Button variant="outline" onClick={onOpenDesk}>Open the Desk</Button>
        {live && <Button className="gap-2" onClick={onSeeFeed}>
          <ExternalLink className="h-5 w-5" aria-hidden="true" />
          {isPrivate ? 'See the demo' : 'See your feed'}
        </Button>}
      </div>
      <div
        className="flex h-[min(560px,60dvh)] w-full max-w-[380px] flex-col gap-3 overflow-hidden rounded-[44px] p-[14px] shadow-[0_24px_60px_-20px_hsl(var(--foreground)/0.35)] md:h-[620px]"
        style={{ background: tint }}
      >
        <header className="rounded-[30px_30px_12px_12px] bg-card px-5 py-4">
          <div className="flex items-center justify-between gap-3">
            <p className="truncate font-display text-[28px] leading-tight">{topicName}</p>
            {live && (
              <span className="setup-rise inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-pop">
                <span className="live-pulse h-2 w-2 rounded-full bg-pop" aria-hidden="true" />
                Ready
              </span>
            )}
          </div>
          {total > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5" aria-hidden="true">
              {lit.map((on, i) => (
                <span
                  key={i}
                  className={cn('h-3 w-3 rounded-full transition-all duration-300', on ? 'scale-[1.15]' : 'bg-muted')}
                  style={on ? { background: colour } : undefined}
                />
              ))}
            </div>
          )}
        </header>

        {events.length > 0 && (
          <section className="setup-rise space-y-2">
            <h3 className="px-1 text-sm font-semibold">What's on</h3>
            <div className="flex gap-2 overflow-hidden">
              {events.slice(0, 6).map((e, i) => {
                const d = new Date(`${e.start_date}T12:00:00`);
                return (
                  <div key={e.id} className="setup-slide flex flex-[0_0_150px] flex-col gap-1 rounded-2xl bg-card p-3" style={{ animationDelay: `${Math.min(i, 3) * 450}ms` }}>
                    <span className="flex items-baseline gap-1.5">
                      <span className="font-display text-[30px] leading-none">{d.getDate()}</span>
                      <span className="text-[13px] text-muted-foreground">{d.toLocaleDateString(undefined, { weekday: 'short' })}</span>
                    </span>
                    <span className="line-clamp-2 text-[15px] font-medium leading-snug">{e.title}</span>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {stories.length > 0 && (
          <section className="setup-rise min-h-0 space-y-2">
            <h3 className="px-1 text-sm font-semibold">Latest</h3>
            <ul className="space-y-2">
              {stories.map((s) => (
                <li key={s.id} className="setup-drop grid grid-cols-[96px_1fr] overflow-hidden rounded-2xl bg-card">
                  {s.image ? (
                    <img src={s.image} alt="" className="h-full min-h-[84px] w-full object-cover" />
                  ) : (
                    <span className="min-h-[84px]" style={{ background: colour }} aria-hidden="true" />
                  )}
                  <div className="space-y-1 p-3">
                    <p className="line-clamp-3 text-base font-semibold leading-snug">{s.title}</p>
                    {s.source && <p className="truncate text-[13px] text-muted-foreground">{s.source}</p>}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {connectedNote && <p className="text-base text-muted-foreground">{connectedNote}</p>}
    </div>
  );
};
