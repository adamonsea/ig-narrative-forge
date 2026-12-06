import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { WorkspaceDrawer } from '@/components/workspace/WorkspaceDrawer';
import { AddStoryDialog } from '@/components/manual/AddStoryDialog';
import { SourceFinder } from './SourceFinder';
import { supabase } from '@/integrations/supabase/client';
import { Skeleton } from '@/components/ui/skeleton';
import { sourceAttempts } from '@/lib/sourceRecovery';

/** One recovery journey shared by Add source and the source's existing drawer. */
export function SourceCannotRead({ site, topicId, rssUrl, tried, method, firecrawlUsed, onRss, onEditLink, onAdded = () => {} }: {
  site: string;
  topicId: string;
  rssUrl?: string | null | undefined;
  tried?: readonly string[] | null | undefined;
  method?: string | null | undefined;
  firecrawlUsed?: boolean | null | undefined;
  onRss?: ((url: string) => void) | undefined;
  onEditLink?: (() => void) | undefined;
  onAdded?: (() => void) | undefined;
}) {
  const [finding, setFinding] = useState(false);
  const [intro, setIntro] = useState(false);
  const attempts = sourceAttempts({ tried, method, firecrawlUsed });
  const { data: topic, error } = useQuery({ queryKey: ['source-alternatives-context', topicId], enabled: finding, queryFn: async () => {
    const { data, error } = await supabase.from('topics').select('name,description,keywords,region,topic_type').eq('id', topicId).single();
    if (error) throw error;
    return data;
  } });
  if (finding) return <section className="space-y-4"><Button variant="ghost" onClick={() => setFinding(false)}>Back</Button>{error ? <p className="text-base text-muted-foreground">Couldn’t find sources. Try again.</p> : topic ? <SourceFinder topicId={topicId} topicName={topic.name} description={`${topic.description ?? ''} Alternatives to ${site}`} keywords={topic.keywords ?? []} topicType={topic.topic_type === 'regional' ? 'regional' : 'keyword'} region={topic.region ?? undefined} onSourceAdded={onAdded} /> : <Skeleton className="h-24 w-full" />}</section>;
  return <section className="space-y-4" aria-label="Source help">
    <p className="text-base">We couldn't read {site}. Some publishers block automated reading. It's their choice, not something you did.</p>
    <div className="rounded-lg bg-muted p-3">
      <p className="text-sm font-medium">We've tried</p>
      <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
        {attempts.map((attempt) => <li key={attempt}>{attempt}</li>)}
      </ul>
    </div>
    <div className="space-y-3">
      <p className="text-sm font-medium">Worth trying next</p>
      <div className="flex flex-wrap gap-3">
        <Button variant="outline" onClick={() => setFinding(true)}>Find similar sources</Button>
        {rssUrl && onRss && <Button variant="outline" onClick={() => onRss(rssUrl)}>Use their RSS feed</Button>}
        {!rssUrl && onEditLink && <Button variant="outline" onClick={onEditLink}>Paste an RSS link</Button>}
        <Button variant="outline" onClick={() => setIntro(true)}>Add stories by link</Button>
      </div>
      {!rssUrl && <p className="text-sm text-muted-foreground">If the publisher lists an RSS or Atom feed, paste its link as the source link.</p>}
    </div>
    <WorkspaceDrawer open={intro} onOpenChange={setIntro} title={`You can still use stories from ${site}`} srDescription="Other ways to bring a story into your feed.">
      <p className="mb-6 text-base">{site} doesn't let us read it automatically, so new stories won't arrive on their own. When you spot one you want, paste its link and we'll turn it into a story for your feed.</p>
      <div className="flex flex-wrap gap-3">
        <AddStoryDialog topicId={topicId} onContentProcessed={onAdded} initialMode="link" triggerLabel="Add a story by link" />
        <Button variant="outline" onClick={() => { setIntro(false); setFinding(true); }}>Find similar sources</Button>
        <Button variant="ghost" onClick={() => setIntro(false)}>Got it</Button>
      </div>
    </WorkspaceDrawer>
  </section>;
}
