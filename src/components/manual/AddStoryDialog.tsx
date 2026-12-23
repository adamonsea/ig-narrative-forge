import React, { useCallback, useState } from 'react';
import { useDropzone } from 'react-dropzone';
import { WorkspaceDrawer } from '@/components/workspace/WorkspaceDrawer';
import { InlineError } from '@/components/ui/editorial';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Upload, Plus, ArrowLeft } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { readOwnerStory, commitOwnerStory } from '@/lib/feedSetup/addStory';
import { useServerFn } from '@tanstack/react-start';
import { useQueryClient } from '@tanstack/react-query';
import { checkSocialLink, saveSocialLink } from '@/lib/socialLinks.functions';
import { LINKS, PLATFORM_NAME, linkAddError, parseSocialLink, type LinkCheck } from '@/lib/socialLinks';
import { SocialLinkCard } from '@/components/feed/SocialLinkCard';

export interface StoryDraft {
  headline: string;
  author: string;
  publication: string;
  publishedAt: string;
  body: string;
  sourceUrl?: string | undefined;
}

interface AddStoryDialogProps {
  topicId: string;
  onContentProcessed: () => void;
  initialMode?: Mode;
  triggerLabel?: string;
}

type Mode = 'paste' | 'link' | 'file';
/** A social post picked by link: the checked link plus the owner's three fields. */
interface Pick { check: Extract<LinkCheck, { ok: true }>; headline: string; postedBy: string; days: number }

export const AddStoryDialog = ({ topicId, onContentProcessed, initialMode = 'paste', triggerLabel = 'Story' }: AddStoryDialogProps) => {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>(initialMode);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<StoryDraft | null>(null);
  const [pendingFile, setPendingFile] = useState<{ bucket: string; path: string; fileName: string } | null>(null);

  const [pasteText, setPasteText] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [pick, setPick] = useState<Pick | null>(null);
  const checkLink = useServerFn(checkSocialLink);
  const saveLink = useServerFn(saveSocialLink);
  const queryClient = useQueryClient();
  // Recognised as soon as it is pasted: a Facebook, Instagram or YouTube link is a post to show, anything else is an article to read.
  const social = parseSocialLink(linkUrl);

  const reset = () => {
    setDraft(null);
    setError(null);
    setStatus('');
    setBusy(false);
    setPendingFile(null);
    setPick(null);
    setPasteText('');
    setLinkUrl('');
  };

  const callExtract = async (body: Record<string, unknown>) => {
    return readOwnerStory(supabase, body);
  };

  const runExtraction = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      const data = await callExtract({ ...body, topicId });
      setDraft(data.draft as StoryDraft);
    } catch (err: any) {
      setError(err?.message || 'Something went wrong');
    } finally {
      setBusy(false);
      setStatus('');
    }
  };

  const handlePaste = () => {
    setStatus('Reading your text…');
    runExtraction({ mode: 'paste', text: pasteText });
  };

  const handleSocialLink = async () => {
    setBusy(true);
    setError(null);
    setStatus('Checking the link…');
    try {
      const c = await checkLink({ data: { topicId, input: linkUrl.trim() } });
      if (!c.ok) setError(linkAddError(c.reason, c.platform ?? social?.platform));
      else setPick({ check: c, headline: c.existing?.headline ?? c.headline, postedBy: c.existing?.postedBy ?? c.postedBy, days: c.existing?.days ?? LINKS.defaultDays });
    } catch {
      setError(linkAddError('failed'));
    } finally {
      setBusy(false);
      setStatus('');
    }
  };

  const handlePublishPick = async () => {
    if (!pick) return;
    setBusy(true);
    setError(null);
    setStatus(pick.check.existing ? 'Updating…' : 'Publishing…');
    try {
      const r = await saveLink({ data: { topicId, input: pick.check.url, headline: pick.headline.trim(), postedBy: pick.postedBy.trim(), days: pick.days } });
      if (!r.ok) { setError(linkAddError(r.reason, r.platform ?? pick.check.platform)); return; }
      await queryClient.invalidateQueries({ queryKey: ['topic-social-links', topicId] });
      onContentProcessed();
      reset();
      setOpen(false);
    } catch {
      setError(linkAddError('failed'));
    } finally {
      setBusy(false);
      setStatus('');
    }
  };

  const handleLink = () => {
    if (social) { void handleSocialLink(); return; }
    setStatus('Fetching the article…');
    runExtraction({ mode: 'link', url: linkUrl.trim() });
  };

  const onDrop = useCallback(
    async (files: File[]) => {
      const file = files[0];
      if (!file) return;
      if (file.size > 20 * 1024 * 1024) {
        setError(`"${file.name}" exceeds the 20MB limit.`);
        return;
      }

      setBusy(true);
      setError(null);
      setStatus(`Uploading ${file.name}…`);

      try {
        const { data: auth } = await supabase.auth.getUser();
        if (!auth?.user) throw new Error('You need to be signed in to add stories.');

        // The temp-uploads policy requires files live under <user-id>/
        const path = `${auth.user.id}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`;
        const { error: uploadError } = await supabase.storage.from('temp-uploads').upload(path, file, {
          contentType: file.type || 'application/octet-stream',
          upsert: true,
        });
        if (uploadError) throw new Error(`Upload failed: ${uploadError.message}`);

        setPendingFile({ bucket: 'temp-uploads', path, fileName: file.name });
        setStatus(`Reading ${file.name}…`);

        const data = await callExtract({
          mode: 'file',
          topicId,
          storageBucket: 'temp-uploads',
          storagePath: path,
          fileName: file.name,
          fileType: file.type,
        });
        setDraft(data.draft as StoryDraft);
      } catch (err: any) {
        setError(err?.message || 'Could not read that file');
      } finally {
        setBusy(false);
        setStatus('');
      }
    },
    [topicId],
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    multiple: false,
    disabled: busy,
    accept: {
      'image/*': ['.png', '.jpg', '.jpeg', '.webp', '.gif'],
      'application/pdf': ['.pdf'],
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
      'text/plain': ['.txt'],
      'text/markdown': ['.md'],
    },
  });

  const handleCommit = async () => {
    if (!draft) return;
    setBusy(true);
    setError(null);
    setStatus('Adding to arrivals…');
    try {
      const data = await commitOwnerStory(supabase, {
        mode, topicId, story: draft,
        ...(pendingFile ? { storageBucket: pendingFile.bucket, storagePath: pendingFile.path, fileName: pendingFile.fileName } : {}),
      });

      toast({
        title: data.duplicate ? 'Already in arrivals' : 'Story added',
        description: data.duplicate
          ? 'This story is already in the arrivals queue.'
          : `"${draft.headline}" is now in the arrivals queue.`,
      });
      onContentProcessed();
      reset();
      setOpen(false);
    } catch (err: any) {
      setError(err?.message || 'Could not add the story');
    } finally {
      setBusy(false);
      setStatus('');
    }
  };

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => { setMode(initialMode); setOpen(true); }} className="gap-2">
        <Plus className="w-4 h-4" />
        {triggerLabel}
      </Button>

      <WorkspaceDrawer
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) reset();
        }}
        title="Add a story"
        srDescription="Paste text, add a link or upload a file."
        size="xl"
      >
        {error && <InlineError message={error} />}

        {pick ? (
          <div className="space-y-4 pt-2">
            {pick.check.existing && <p role="status" className="text-base">Already in your feed. Publishing updates it.</p>}
            <div className="space-y-2">
              <Label htmlFor="pick-headline">Headline</Label>
              <Input id="pick-headline" value={pick.headline} maxLength={LINKS.headlineMax} disabled={busy}
                onChange={(e) => setPick({ ...pick, headline: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pick-by">Posted by</Label>
              <Input id="pick-by" value={pick.postedBy} maxLength={LINKS.postedByMax} disabled={busy}
                onChange={(e) => setPick({ ...pick, postedBy: e.target.value })} />
            </div>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Show for</legend>
              <div className="flex gap-2">
                {LINKS.showDays.map((d) => (
                  <Button key={d} type="button" variant={pick.days === d ? 'default' : 'outline'} aria-pressed={pick.days === d} disabled={busy}
                    className="min-h-11 flex-1" onClick={() => setPick({ ...pick, days: d })}>{d} days</Button>
                ))}
              </div>
            </fieldset>
            <div className="rounded-2xl border border-border" aria-label="How readers see it">
              <SocialLinkCard preview key={pick.check.url}
                link={{ platform: pick.check.platform, url: pick.check.url, kind: pick.check.kind, headline: pick.headline.trim() || 'Headline', posted_by: pick.postedBy.trim() || '…', yt_thumbnail_url: pick.check.thumbnail }} />
            </div>
            <div className="sticky -bottom-6 -mx-1 flex items-center justify-between gap-3 bg-background px-1 py-3">
              <Button variant="ghost" onClick={() => { setPick(null); setError(null); }} disabled={busy} className="min-h-11 gap-2">
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                Back
              </Button>
              <Button onClick={() => { void handlePublishPick(); }} disabled={busy || !pick.headline.trim() || !pick.postedBy.trim()} className="min-h-11">
                {busy ? status || 'Working…' : 'Publish'}
              </Button>
            </div>
          </div>
        ) : !draft ? (
          <Tabs value={mode} onValueChange={(v) => { setMode(v as Mode); setError(null); }}>
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="paste">Paste</TabsTrigger>
              <TabsTrigger value="link">Link</TabsTrigger>
              <TabsTrigger value="file">File</TabsTrigger>
            </TabsList>

            <TabsContent value="paste" className="space-y-3 pt-4">
              <Label htmlFor="paste-text">Text</Label>
              <Textarea
                id="paste-text"
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder="Headline and story text"
                className="min-h-[220px]"
                disabled={busy}
              />
              <Button onClick={handlePaste} disabled={busy || pasteText.trim().length < 50} className="w-full">
                {busy ? status || 'Working…' : 'Continue'}
              </Button>
            </TabsContent>

            <TabsContent value="link" className="space-y-3 pt-4">
              <Label htmlFor="link-url">Link</Label>
              <Input
                id="link-url"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="https://example.com/news/story"
                disabled={busy}
              />
              {social && <p role="status" className="text-sm text-muted-foreground">{PLATFORM_NAME[social.platform]} post</p>}
              <Button onClick={handleLink} disabled={busy || !linkUrl.trim()} className="w-full">
                {busy ? status || 'Working…' : social ? 'Next' : 'Fetch'}
              </Button>
            </TabsContent>

            <TabsContent value="file" className="pt-4">
              <div
                {...getRootProps()}
                className={`border-2 border-dashed rounded-lg p-10 text-center transition-all cursor-pointer ${
                  isDragActive ? 'border-primary bg-primary/10' : 'border-muted-foreground/25 hover:border-primary/50'
                } ${busy ? 'opacity-60 pointer-events-none' : ''}`}
              >
                <input {...getInputProps()} />
                <div className="flex flex-col items-center gap-2">
                  <Upload className="w-8 h-8 text-muted-foreground" aria-hidden="true" />
                  <p className="font-medium text-base">{busy ? status || 'Working…' : 'Drop a file or click'}</p>
                  <p className="text-sm text-muted-foreground">Picture, PDF, Word or text · 20MB</p>
                </div>
              </div>
            </TabsContent>
          </Tabs>
        ) : (
          <div className="space-y-4 pt-2">
            <div className="space-y-2">
              <Label htmlFor="draft-headline">Headline</Label>
              <Input
                id="draft-headline"
                value={draft.headline}
                onChange={(e) => setDraft({ ...draft, headline: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-2">
                <Label htmlFor="draft-author">Author</Label>
                <Input
                  id="draft-author"
                  value={draft.author}
                  placeholder="Unknown"
                  onChange={(e) => setDraft({ ...draft, author: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="draft-publication">Publication</Label>
                <Input
                  id="draft-publication"
                  value={draft.publication}
                  placeholder="e.g. Eastbourne Herald"
                  onChange={(e) => setDraft({ ...draft, publication: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="draft-date">Published</Label>
                <Input
                  id="draft-date"
                  type="date"
                  value={draft.publishedAt?.slice(0, 10) ?? ''}
                  onChange={(e) => setDraft({ ...draft, publishedAt: e.target.value })}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="draft-source">Source link (optional)</Label>
              <Input
                id="draft-source"
                value={draft.sourceUrl ?? ''}
                placeholder="https://…"
                onChange={(e) => setDraft({ ...draft, sourceUrl: e.target.value })}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="draft-body">Story text</Label>
              <Textarea
                id="draft-body"
                value={draft.body}
                onChange={(e) => setDraft({ ...draft, body: e.target.value })}
                className="min-h-[260px] text-base"
              />
              <p className="text-sm text-muted-foreground">
                {draft.body.trim().split(/\s+/).filter(Boolean).length} words
              </p>
            </div>

            <div className="flex items-center justify-between gap-3">
              <Button variant="ghost" onClick={() => { setDraft(null); setError(null); }} disabled={busy} className="gap-2">
                <ArrowLeft className="w-4 h-4" />
                Back
              </Button>
              <Button onClick={handleCommit} disabled={busy || draft.body.trim().length < 50} className="gap-2">
                <Plus className="w-4 h-4" aria-hidden="true" />
                {busy ? status || 'Working…' : 'Add to Story pool'}
              </Button>
            </div>
          </div>
        )}
      </WorkspaceDrawer>
    </>
  );
};
