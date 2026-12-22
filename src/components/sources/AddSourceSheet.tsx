import { useEffect, useState } from 'react';
import { ArrowLeft, Info, Loader2 } from 'lucide-react';
import { WorkspaceDrawer } from '@/components/workspace/WorkspaceDrawer';
import { useTopicSocial } from '@/hooks/useTopicSocial';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { EventSourceAddPanel } from '@/components/events/EventSources';
import { detectSourceKind, isEventsSourceKind } from '@/lib/whatsOn';
import { SourceIcon } from './SourceCard';
import { SourceFinder, type SourceFinderProps } from './SourceFinder';
import { ShopSuggestions } from './ShopSuggestions';
import { isOrganiserShop, ticketPlatformOf } from '@/lib/ticketPlatforms';
import { addSourceNameFromLink, addSourceHost } from '@/lib/addSource';

import { useTrustGuard } from "@/hooks/useTrustGuard";
import type { SourceReadResult } from '@/lib/sourceResilience.functions';
import { stripTracking } from '@/lib/cleanUrl';
import { InlineError } from '@/components/ui/editorial';
import { channelAddError, isYouTubeLink, parseChannelInput } from '@/lib/socialSources';
import { useAddChannel } from '@/hooks/useAddChannel';
import { accountAddError, isBlueskyLink, parseBlueskyInput } from '@/lib/blueskySources';

export interface NewNewsSource { name: string; url: string; trust: boolean; trustDays: number; reading?: SourceReadResult }

type Step = 'link' | 'news' | 'events' | 'find' | 'social';

/**
 * Add source as a short wizard in the Desk's side drawer:
 * link first → kind detected from the link → only that kind's fields.
 * "Find sources" (AI suggestions) is a quiet option on the first step.
 * A YouTube channel link is followed as a channel straight from step one; YouTube is never read as a website.
 */
export function AddSourceSheet({
  open, onOpenChange, topicId, finder, onAddNews, onEventsSaved, onChannelAdded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  topicId: string;
  finder: SourceFinderProps | null;
  onAddNews: (source: NewNewsSource) => Promise<boolean>;
  onEventsSaved: () => void;
  onChannelAdded?: (name: string, platform?: 'bluesky') => void;
}) {
  const [step, setStep] = useState<Step>('link');
  const [url, setUrl] = useState('');
  const [sourceType, setSourceType] = useState<'auto' | 'website' | 'youtube' | 'bluesky'>('auto');
  const { social } = useTopicSocial(topicId);
  const [name, setName] = useState('');
  const [trust, setTrust] = useState(false);
  const trustCheck = useTrustGuard(topicId);
  const [trustDays, setTrustDays] = useState(1);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const addChannel = useAddChannel(topicId);

  useEffect(() => {
    if (!open) { setStep('link'); setUrl(''); setSourceType('auto'); setName(''); setTrust(false); setTrustDays(1); setAdding(false); setError(null); }
  }, [open]);

  const host = addSourceHost(url);
  const broad = Boolean(url.trim()) && trustCheck({ url: url.trim(), name }) === "broad";
  const platform = step === 'events' ? ticketPlatformOf(url) : null;
  const organiser = platform ? isOrganiserShop(url) : false;
  // The link is saved as it is; the first read runs in the background once the source is added.
  const next = async () => {
    if (!url.trim() || adding) return;
    const raw = url.trim();
    const chosen = sourceType === 'youtube' || sourceType === 'bluesky' ? sourceType
      : sourceType === 'auto' && (isBlueskyLink(raw) || /^@?[^/\s]+\.bsky\.social$/i.test(raw)) ? 'bluesky'
      : sourceType === 'auto' && isYouTubeLink(raw) ? 'youtube' : null;
    if (chosen) { await follow(raw, chosen); return; }
    if (sourceType === 'auto' && raw.startsWith('@')) { setError(null); setStep('social'); return; }
    if (!host) { setError('Enter a website link or @handle.'); return; }
    const clean = stripTracking(/^(https?|webcal):\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`);
    setUrl(clean); setError(null);
    setName(addSourceNameFromLink(clean));
    setStep(isEventsSourceKind(detectSourceKind(clean)) ? 'events' : 'news');
  };

  const follow = async (input: string, kind: 'youtube' | 'bluesky') => {
    const valid = kind === 'youtube' ? parseChannelInput(input) : parseBlueskyInput(input);
    if (!valid) { setError(kind === 'youtube' ? channelAddError('not_channel') : accountAddError('not_account')); return; }
    setAdding(true); setError(null);
    const res = await addChannel(input, kind);
    setAdding(false);
    if (res.ok) { onChannelAdded?.(res.name, ...(kind === 'bluesky' ? ['bluesky' as const] : [])); onOpenChange(false); }
    else setError(kind === 'youtube' ? channelAddError(res.reason) : accountAddError(res.reason));
  };

  const addNews = async () => {
    setAdding(true); setError(null);
    const ok = await onAddNews({ name: name.trim(), url: url.trim(), trust: trust && !broad, trustDays });
    setAdding(false);
    if (ok) onOpenChange(false);
    else setError("Couldn't add this source. Check the link, then try again.");
  };

  return (
    <WorkspaceDrawer open={open} onOpenChange={onOpenChange} title={step === 'find' ? 'Find sources' : 'Add source'} size="lg" srDescription="Add a website, YouTube channel or Bluesky account.">
      {step !== 'link' && <Button variant="ghost" className="min-h-11 text-muted-foreground" onClick={() => { setError(null); setStep('link'); }}><ArrowLeft className="mr-1 h-4 w-4" aria-hidden />Back</Button>}
      <div className="space-y-4">

          {step === 'link' && (
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void next(); }}>
              <div className="space-y-2">
                <Label htmlFor="add-source-link" className="text-sm">Link or @handle</Label>
                <Input id="add-source-link" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Link or @handle" className="min-h-11 text-base" />
              </div>
              {social.enabled && <Select value={sourceType} onValueChange={(v) => { if (v === 'auto' || v === 'website' || v === 'youtube' || v === 'bluesky') setSourceType(v); }}>
                <SelectTrigger aria-label="Source type" className="min-h-11"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="auto">Detect automatically</SelectItem><SelectItem value="website">Website</SelectItem><SelectItem value="youtube">YouTube</SelectItem><SelectItem value="bluesky">Bluesky</SelectItem></SelectContent>
              </Select>}
              <div className="flex items-center justify-between gap-3">
                {finder ? (
                  <Button type="button" variant="link" className="h-auto px-0 text-muted-foreground" onClick={() => setStep('find')}>Find sources</Button>
                ) : <span />}
                <Button type="submit" className="min-h-11" disabled={!url.trim() || adding}>{adding ? 'Adding' : 'Next'}</Button>
              </div>
              {error && <InlineError message={error} />}
            </form>
          )}

          {step === 'social' && <div className="space-y-3">
            <p className="text-base">YouTube or Bluesky?</p>
            <div className="flex gap-3"><Button variant="outline" className="min-h-11" disabled={adding} onClick={() => void follow(url.trim(), 'youtube')}>YouTube</Button><Button variant="outline" className="min-h-11" disabled={adding} onClick={() => void follow(url.trim(), 'bluesky')}>Bluesky</Button></div>
            {error && <InlineError message={error} />}
          </div>}

          {(step === 'news' || step === 'events') && (
            <>
              <div className="flex items-center gap-3">
                <SourceIcon domain={host} />
                <p className="min-w-0 flex-1 truncate text-base text-muted-foreground">{host}</p>
                <ToggleGroup type="single" size="sm" variant="outline" value={step}
                  onValueChange={(v) => { if (v === 'news' || v === 'events') setStep(v); }} aria-label="Kind of source">
                  <ToggleGroupItem value="news">News</ToggleGroupItem>
                  <ToggleGroupItem value="events">What's on</ToggleGroupItem>
                </ToggleGroup>
              </div>

              {step === 'news' ? (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="add-source-name" className="text-sm">Name</Label>
                    <Input id="add-source-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Label htmlFor="add-source-trust" className="text-base font-normal">Trust everything</Label>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button type="button" className="rounded text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="About trust everything">
                            <Info className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent className="max-w-xs">Skips the relevance check. Keep the time window short.</TooltipContent>
                      </Tooltip>
                    </div>
                    <Switch id="add-source-trust" checked={trust && !broad} disabled={broad} onCheckedChange={setTrust} />
                  </div>
                  {broad && <p className="text-sm text-muted-foreground">Broad site — keyword filtering recommended</p>}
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
                  <Button onClick={addNews} disabled={adding || !name.trim()}>
                    {adding && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}Add
                  </Button>
                  {error && <InlineError message={error} />}
                </div>
              ) : platform && !organiser ? (
                // The platform's own site: list its organisers for this feed, one tap each
                <ShopSuggestions topicId={topicId} platformUrl={url} onAdded={onEventsSaved}
                  emptyText={`No organisers found for this feed. Paste an organiser's page, like grovetheatre.${platform.domain}.`} />
              ) : (
                <div className="space-y-6">
                  <EventSourceAddPanel topicId={topicId} url={url} onSaved={() => { onEventsSaved(); onOpenChange(false); }} />
                  {platform && <ShopSuggestions topicId={topicId} platformUrl={url} title={`More on ${platform.label}`} onAdded={onEventsSaved} />}
                </div>
              )}
            </>
          )}

          {step === 'find' && finder && <SourceFinder {...finder} />}
        </div>
    </WorkspaceDrawer>
  );
}
