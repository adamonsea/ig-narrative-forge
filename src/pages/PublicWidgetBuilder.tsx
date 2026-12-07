import { useState, useEffect, useRef } from "react";
import { WIDGET_JS_VERSION } from '@/lib/widgetEmbed';
import { useParams, Link } from "@/lib/router-compat";
import { Helmet } from "react-helmet-async";
import { supabase } from "@/integrations/supabase/client";
import { edgeErrorMessage } from "@/lib/edgeError";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Copy, Check, Code, Eye, ArrowLeft, Upload, X, Loader2, Link2 } from "lucide-react";
import { SaveIndicator, type SaveState } from "@/components/ui/editorial";
import {
  WIDGET_SETTINGS_PARAM,
  applySavedSources,
  decodeWidgetSettings,
  encodeWidgetSettings,
  parseWidgetSettings,
  settingsToSave,
  widgetSettingsStorageKey,
  type WidgetBuilderSettings,
} from "@/lib/widgetBuilderSettings";
import { useToast } from "@/hooks/use-toast";
import { EventSourcePicker, hiddenEventSourcesParam, type EventSourceCount } from "@/components/widget/EventSourcePicker";
import { LiveWidgetPreview } from "@/components/widget/LiveWidgetPreview";
import { WidgetContentChoice } from "@/components/widget/WidgetContentChoice";
import { WidgetStyleChoice } from "@/components/widget/WidgetStyleChoice";
import { PreviewJumpButton } from "@/components/widget/PreviewJumpButton";
import type { ResolvedWidgetContent, WidgetContent, WidgetStyle } from "@/lib/widgetContent";

interface TopicData {
  id: string;
  name: string;
  slug: string;
  public_widget_builder_enabled: boolean;
  branding_config?: {
    primary_color?: string | undefined;
    logo_url?: string | undefined;
    icon_url?: string | undefined;
  } | null;
}

interface WidgetConfig {
  maxHeadlines: number;
  theme: 'auto' | 'light' | 'dark';
  accent: string;
  width: string;
  customTitle: string;
  customAvatar: string;
  showSubscribe: boolean;
  frequency: 'daily' | 'weekly';
  sources: string[];
  featuredSources: string[];
  /** Days each featured source keeps its top slot, keyed by publication name */
  featuredDaysBySource: Record<string, number>;
  content: WidgetContent;
  style: WidgetStyle;
}

interface FeedSource {
  name: string;
  count: number;
}


/** What the feed can show in a widget, and what "auto" picks for it. */
interface FeedAvailability {
  stories: boolean;
  events: boolean;
  auto: ResolvedWidgetContent;
}

export default function PublicWidgetBuilder() {
  const { slug } = useParams<{ slug: string }>();
  const { toast } = useToast();
  
  const [topic, setTopic] = useState<TopicData | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [copied, setCopied] = useState(false);
  const [availability, setAvailability] = useState<FeedAvailability | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarFileName, setAvatarFileName] = useState<string | null>(null);
  const [availableSources, setAvailableSources] = useState<FeedSource[]>([]);
  const [eventSources, setEventSources] = useState<EventSourceCount[]>([]);
  const [hiddenEventSources, setHiddenEventSources] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Saved settings: restored once per feed, then remembered on every change
  const restoredRef = useRef<Partial<WidgetBuilderSettings> | null>(null);
  const [restored, setRestored] = useState(false);
  const [sourcesLoaded, setSourcesLoaded] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const previewRef = useRef<HTMLDivElement>(null);
  // Uploading a logo needs an account; signed-out visitors paste an image link instead
  const [signedIn, setSignedIn] = useState(false);
  const [previewTheme, setPreviewTheme] = useState<'light' | 'dark'>('light');
  
  const [config, setConfig] = useState<WidgetConfig>({
    maxHeadlines: 5,
    theme: 'auto',
    accent: '',
    width: 'responsive',
    customTitle: '',
    customAvatar: '',
    showSubscribe: false,
    frequency: 'daily',
    sources: [],
    featuredSources: [],
    featuredDaysBySource: {},
    content: 'auto',
    style: 'list',
  });

  // Restore saved settings: a shared link wins, then this device
  useEffect(() => {
    if (!slug) return;
    let saved: Partial<WidgetBuilderSettings> | null = null;
    try {
      saved = decodeWidgetSettings(new URLSearchParams(window.location.search).get(WIDGET_SETTINGS_PARAM));
      if (!saved) {
        const stored = window.localStorage.getItem(widgetSettingsStorageKey(slug));
        if (stored) saved = parseWidgetSettings(JSON.parse(stored));
      }
    } catch {
      saved = null;
    }
    restoredRef.current = saved;
    if (saved) setConfig(prev => ({ ...prev, ...saved }));
    setRestored(true);
  }, [slug]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSignedIn(!!data.session));
  }, []);

  // The preview follows the chosen theme; Auto follows this device
  useEffect(() => {
    if (config.theme !== 'auto') setPreviewTheme(config.theme);
    else setPreviewTheme(window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  }, [config.theme]);

  // Load topic data
  useEffect(() => {
    const loadTopic = async () => {
      if (!slug) return;
      
      const { data, error } = await supabase
        .from('topics')
        .select('id, name, slug, public_widget_builder_enabled, branding_config')
        .eq('slug', slug)
        .eq('is_public', true)
        .single();
      
      if (error || !data) {
        setNotFound(true);
        setLoading(false);
        return;
      }
      
      if (!data.public_widget_builder_enabled) {
        setNotFound(true);
        setLoading(false);
        return;
      }
      
      setTopic(data as unknown as TopicData);
      
      // Set default accent from branding config
      const brandingConfig = data.branding_config as TopicData['branding_config'];
      if (brandingConfig?.primary_color) {
        setConfig(prev => prev.accent ? prev : ({
          ...prev,
          accent: brandingConfig.primary_color || ''
        }));
      }
      
      setLoading(false);
    };
    
    loadTopic();
  }, [slug]);

  const FUNCTIONS_BASE = `${import.meta.env['VITE_SUPABASE_URL'] || 'https://eezeenews.supabase.co'}/functions/v1`;

  // Load the publications that appear in this feed
  useEffect(() => {
    if (!slug || !topic) return;
    let cancelled = false;

    fetch(`${FUNCTIONS_BASE}/widget-feed-data?feed=${slug}&mode=sources`)
      .then(res => res.json())
      .then(data => {
        if (cancelled) return;
        const list: FeedSource[] = data?.sources || [];
        setAvailableSources(list);
        setEventSources(data?.eventSources || []);
        setHiddenEventSources([]);
        const picked = applySavedSources(restoredRef.current, list.map(s => s.name));
        setConfig(prev => ({ ...prev, ...picked }));
      })
      .catch(err => console.error('Failed to fetch sources:', err))
      .finally(() => { if (!cancelled) setSourcesLoaded(true); });

    return () => { cancelled = true; };
  }, [slug, topic]);

  const sourcesParam = availableSources.length > 0 && config.sources.length < availableSources.length
    ? config.sources.join(',')
    : '';
  const hideEventsParam = hiddenEventSourcesParam(eventSources, hiddenEventSources);
  const featuredParam = config.featuredSources.join(',');
  // Days list aligned with the featured list order (per source)
  const featuredDaysParam = config.featuredSources
    .map(name => config.featuredDaysBySource[name] ?? 2)
    .join(',');

  const savedSettings = settingsToSave(config, !sourcesParam);

  // Remember settings on this device whenever they change
  useEffect(() => {
    if (!slug || !restored || !sourcesLoaded) return;
    try {
      window.localStorage.setItem(widgetSettingsStorageKey(slug), JSON.stringify(savedSettings));
      restoredRef.current = savedSettings;
      setSaveState('saved');
    } catch {
      setSaveState('not-saved');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, restored, sourcesLoaded, JSON.stringify(savedSettings)]);

  const handleCopySettingsLink = async () => {
    const url = `${window.location.origin}/@${slug}/widget?${WIDGET_SETTINGS_PARAM}=${encodeWidgetSettings(savedSettings)}`;
    try {
      await navigator.clipboard.writeText(url);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      toast({ title: "Couldn't copy link", variant: "destructive" });
    }
  };

  const toggleSource = (name: string) => {
    setConfig(prev => {
      const included = prev.sources.includes(name);
      return {
        ...prev,
        sources: included ? prev.sources.filter(s => s !== name) : [...prev.sources, name],
        featuredSources: included ? prev.featuredSources.filter(s => s !== name) : prev.featuredSources,
      };
    });
  };

  const toggleFeaturedSource = (name: string) => {
    setConfig(prev => ({
      ...prev,
      featuredSources: prev.featuredSources.includes(name)
        ? prev.featuredSources.filter(s => s !== name)
        : [...prev.featuredSources, name],
    }));
  };

  // What this feed can show (news, events) and what "auto" picks
  useEffect(() => {
    if (!slug || !topic) return;
    let cancelled = false;
    fetch(`${FUNCTIONS_BASE}/widget-feed-data?feed=${slug}&max=1`)
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (cancelled || !data?.available) return;
        const auto: ResolvedWidgetContent = data.content === 'events' || data.content === 'both' ? data.content : 'stories';
        setAvailability({ stories: !!data.available.stories, events: !!data.available.events, auto });
      })
      .catch(err => console.error('Failed to fetch widget content:', err));
    return () => { cancelled = true; };
  }, [slug, topic]);

  // The content shown: the owner's pick, else what the feed decides
  const shownContent: ResolvedWidgetContent = config.content === 'auto' ? (availability?.auto ?? 'stories') : config.content;
  const canChooseContent = !!availability?.stories && !!availability?.events;

  // Validate avatar URL (must be http/https to prevent XSS)
  const isValidAvatarUrl = (url: string) => {
    if (!url) return true;
    return url.startsWith('http://') || url.startsWith('https://');
  };

  // Handle avatar file upload
  const handleAvatarUpload = async (file: File) => {
    // Validate file type
    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      toast({
        title: "Invalid file type",
        description: "Please upload a PNG, JPEG, or WebP image.",
        variant: "destructive",
      });
      return;
    }

    // Validate file size (500KB max)
    if (file.size > 500 * 1024) {
      toast({
        title: "File too large",
        description: "Maximum file size is 500KB.",
        variant: "destructive",
      });
      return;
    }

    setAvatarUploading(true);

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('feedSlug', slug || 'custom');

      const { data: result, error: fnError } = await supabase.functions.invoke(
        'widget-avatar-upload',
        { body: formData }
      );

      if (fnError) {
        throw new Error(await edgeErrorMessage(fnError, 'Upload failed'));
      }

      if (!result?.url) {
        throw new Error(result?.error || 'Upload failed');
      }


      setConfig(prev => ({ ...prev, customAvatar: result.url }));
      setAvatarFileName(file.name);
      
      toast({
        title: "Avatar uploaded",
        description: "Your custom avatar has been uploaded successfully.",
      });
    } catch (error) {
      console.error('Avatar upload error:', error);
      toast({
        title: "Upload failed",
        description: error instanceof Error ? error.message : "Failed to upload avatar. Please try again.",
        variant: "destructive",
      });
    } finally {
      setAvatarUploading(false);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleAvatarUpload(file);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) {
      handleAvatarUpload(file);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const removeAvatar = () => {
    setConfig(prev => ({ ...prev, customAvatar: '' }));
    setAvatarFileName(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const generateEmbedCode = () => {
    if (!slug) return '';
    
    let code = `<div id="curatr-widget" data-feed="${slug}"`;
    
    if (config.maxHeadlines !== 5) {
      code += ` data-max="${config.maxHeadlines}"`;
    }
    if (config.theme !== 'auto') {
      code += ` data-theme="${config.theme}"`;
    }
    if (config.accent) {
      code += ` data-accent="${config.accent}"`;
    }
    if (config.width !== 'responsive') {
      code += ` data-width="${config.width}"`;
    }
    if (config.customTitle) {
      code += ` data-title="${config.customTitle.replace(/"/g, '&quot;')}"`;
    }
    if (config.customAvatar && isValidAvatarUrl(config.customAvatar)) {
      code += ` data-avatar="${config.customAvatar.replace(/"/g, '&quot;')}"`;
    }
    if (config.showSubscribe) {
      code += ` data-subscribe="true"`;
      if (config.frequency === 'weekly') {
        code += ` data-frequency="weekly"`;
      }
    }
    if (sourcesParam) {
      code += ` data-sources="${sourcesParam.replace(/"/g, '&quot;')}"`;
    }
    if (hideEventsParam) {
      code += ` data-hide-event-sources="${hideEventsParam.replace(/"/g, '&quot;')}"`;
    }
    if (featuredParam) {
      code += ` data-featured="${featuredParam.replace(/"/g, '&quot;')}"`;
      code += ` data-featured-days="${featuredDaysParam}"`;
    }
    if (config.content !== 'auto') {
      code += ` data-content="${config.content}"`;
    }
    if (config.style === 'cards') {
      code += ` data-style="cards"`;
    }

    
    code += `></div>\n<script src="${window.location.origin}/widget.js?v=${WIDGET_JS_VERSION}" async></script>`;
    
    return code;
  };

  const getPreviewWidth = () => {
    if (config.width === 'responsive') return '100%';
    if (config.width === 'wide') return '100%';
    return config.width;
  };

  const getPreviewMaxWidth = () => {
    if (config.width === 'responsive') return '480px';
    if (config.width === 'wide') return '1000px';
    return config.width === '100%' ? 'none' : `min(${config.width}, 100%)`;
  };

  const previewAttrs = (theme: 'light' | 'dark'): Record<string, string> => ({
    feed: slug || '',
    max: String(config.maxHeadlines),
    theme,
    accent: config.accent,
    width: config.width,
    title: config.customTitle,
    avatar: isValidAvatarUrl(config.customAvatar) ? config.customAvatar : '',
    subscribe: config.showSubscribe ? 'true' : '',
    frequency: config.showSubscribe && config.frequency === 'weekly' ? 'weekly' : '',
    sources: sourcesParam,
    'hide-event-sources': hideEventsParam,
    featured: featuredParam,
    'featured-days': featuredParam ? featuredDaysParam : '',
    content: config.content === 'auto' ? '' : config.content,
    style: config.style === 'cards' ? 'cards' : '',
  });

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(generateEmbedCode());
      setCopied(true);
      toast({
        title: "Copied!",
        description: "Embed code copied to clipboard",
      });
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      toast({
        title: "Failed to copy",
        description: "Please select and copy manually",
        variant: "destructive",
      });
    }
  };

  if (loading) {
    return (
      <div className="min-h-dvh bg-background flex items-center justify-center">
        <div className="animate-pulse text-muted-foreground">Loading...</div>
      </div>
    );
  }

  if (notFound || !topic) {
    return (
      <div className="min-h-dvh bg-background flex flex-col items-center justify-center p-4">
        <Helmet>
          <title>Widget Builder Not Available</title>
        </Helmet>
        <h1 className="text-2xl font-bold mb-2">Widget Builder Not Available</h1>
        <p className="text-muted-foreground mb-4">This feed doesn't have a public widget builder enabled.</p>
        <Link to={`/feed/${slug}`}>
          <Button variant="outline">
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back to Feed
          </Button>
        </Link>
      </div>
    );
  }

  const accentColor = config.accent || topic.branding_config?.primary_color || '#3b82f6';
  const logoUrl = topic.branding_config?.logo_url;

  return (
    <div className="min-h-dvh bg-background">
      <Helmet>
        <title>Embed {topic.name} Widget | Curatr</title>
        <meta name="description" content={`Add ${topic.name} headlines to your website with an embeddable widget`} />
      </Helmet>

      {/* Header */}
      <header className="border-b bg-card">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center gap-4">
            <Link to={`/feed/${slug}`} className="text-muted-foreground hover:text-foreground transition-colors">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div className="flex items-center gap-3">
              {logoUrl ? (
                <img src={logoUrl} alt={topic.name} className="w-8 h-8 rounded-full object-cover" />
              ) : (
                <div 
                  className="w-8 h-8 rounded-full flex items-center justify-center text-white font-bold text-sm"
                  style={{ background: accentColor }}
                >
                  {topic.name.charAt(0)}
                </div>
              )}
              <div>
                <h1 className="font-semibold">{topic.name} Widget</h1>
                <p className="text-sm text-muted-foreground">Embed headlines on your website</p>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="container mx-auto px-4 py-8">
        <div className="grid lg:grid-cols-2 gap-8">
          {/* Configuration */}
          <div className="min-w-0 space-y-6">
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <CardTitle className="flex items-center gap-2">
                    <Code className="w-5 h-5" />
                    Configure Widget
                  </CardTitle>
                  <div className="flex items-center gap-2">
                    <SaveIndicator state={saveState} />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleCopySettingsLink}
                      disabled={!saveState}
                      title="Copy a link that reopens these settings on any device"
                    >
                      {linkCopied ? <Check className="w-4 h-4 mr-1" /> : <Link2 className="w-4 h-4 mr-1" />}
                      {linkCopied ? "Copied" : "Copy link"}
                    </Button>
                  </div>
                </div>
                <CardDescription>
                  Customize how the widget appears on your website
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label>Widget title</Label>
                  <input
                    type="text"
                    value={config.customTitle}
                    onChange={(e) => setConfig(prev => ({ ...prev, customTitle: e.target.value }))}
                    placeholder={topic.name}
                    className="w-full px-3 py-2 border rounded-md bg-background text-sm"
                    maxLength={100}
                  />
                  <p className="text-xs text-muted-foreground">
                    Leave blank to use "{topic.name}"
                  </p>
                </div>

                <WidgetStyleChoice
                  value={config.style}
                  onChange={(v) => setConfig(prev => ({ ...prev, style: v }))}
                />

                {canChooseContent && (
                  <WidgetContentChoice
                    value={shownContent}
                    onChange={(v) => setConfig(prev => ({ ...prev, content: v }))}
                  />
                )}

                <div className="space-y-2">
                  <Label>{config.style === 'cards' ? 'Cards to show' : shownContent === 'events' ? 'Events to show' : 'Headlines to show'}</Label>
                  <Select
                    value={String(config.maxHeadlines)}
                    onValueChange={(v) => setConfig(prev => ({ ...prev, maxHeadlines: parseInt(v) }))}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {[3, 5, 7, 10].map(n => (
                        <SelectItem key={n} value={String(n)}>{n}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>Theme</Label>
                  <Select
                    value={config.theme}
                    onValueChange={(v) => setConfig(prev => ({ ...prev, theme: v as WidgetConfig['theme'] }))}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="auto">Auto (match system)</SelectItem>
                      <SelectItem value="light">Light</SelectItem>
                      <SelectItem value="dark">Dark</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>Width</Label>
                  <Select
                    value={config.width}
                    onValueChange={(v) => setConfig(prev => ({ ...prev, width: v }))}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="wide">Wide (max 1000px) — with images</SelectItem>
                      <SelectItem value="responsive">Responsive (max 480px)</SelectItem>
                      <SelectItem value="100%">Full width</SelectItem>
                      <SelectItem value="400px">400px</SelectItem>
                      <SelectItem value="350px">350px</SelectItem>
                      <SelectItem value="300px">300px</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Wide layout shows featured story with image
                  </p>
                </div>

                <div className="space-y-2">
                  <Label>Accent color</Label>
                  <div className="flex gap-2">
                    <input
                      type="color"
                      value={accentColor}
                      onChange={(e) => setConfig(prev => ({ ...prev, accent: e.target.value }))}
                      className="w-10 h-10 rounded border cursor-pointer"
                    />
                    <input
                      type="text"
                      value={config.accent || accentColor}
                      onChange={(e) => setConfig(prev => ({ ...prev, accent: e.target.value }))}
                      placeholder={accentColor}
                      className="flex-1 px-3 py-2 border rounded-md bg-background text-sm"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Custom avatar (optional)</Label>
                  {signedIn && (
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleFileSelect}
                      className="hidden"
                    />
                  )}
                  
                  {!signedIn && !(config.customAvatar && isValidAvatarUrl(config.customAvatar)) ? (
                    <input
                      type="url"
                      inputMode="url"
                      aria-label="Avatar image link"
                      value={config.customAvatar}
                      onChange={(e) => setConfig(prev => ({ ...prev, customAvatar: e.target.value.trim() }))}
                      placeholder="https://example.com/logo.png"
                      className="w-full px-3 py-2 border rounded-md bg-background text-sm"
                    />
                  ) : config.customAvatar && isValidAvatarUrl(config.customAvatar) ? (
                    <div className="flex items-center gap-3 p-3 border rounded-md bg-muted/50">
                      <img 
                        src={config.customAvatar} 
                        alt="Avatar preview" 
                        className="w-12 h-12 rounded-full object-cover border-2 border-background shadow-sm"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = '';
                        }}
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">
                          {avatarFileName || 'Custom avatar'}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Click × to remove
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="shrink-0"
                        onClick={removeAvatar}
                        aria-label="Remove avatar"
                      >
                        <X className="w-4 h-4" />
                      </Button>
                    </div>
                  ) : (
                    <div
                      onClick={() => fileInputRef.current?.click()}
                      onDrop={handleDrop}
                      onDragOver={handleDragOver}
                      className="flex flex-col items-center justify-center p-6 border-2 border-dashed rounded-md cursor-pointer hover:border-primary/50 hover:bg-muted/50 transition-colors"
                    >
                      {avatarUploading ? (
                        <>
                          <Loader2 className="w-8 h-8 text-muted-foreground animate-spin mb-2" />
                          <p className="text-sm text-muted-foreground">Uploading...</p>
                        </>
                      ) : (
                        <>
                          <Upload className="w-8 h-8 text-muted-foreground mb-2" />
                          <p className="text-sm font-medium">Upload image</p>
                          <p className="text-xs text-muted-foreground mt-1">
                            or drag and drop
                          </p>
                        </>
                      )}
                    </div>
                  )}
                  
                  {config.customAvatar && !isValidAvatarUrl(config.customAvatar) ? (
                    <p className="text-xs text-destructive">Use a link starting with https://</p>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Ideal size: <strong>128×128px</strong> (square).{signedIn ? ' Max 500KB. PNG, JPG, or WebP.' : ''}
                    </p>
                  )}
                </div>

                {/* Subscribe box */}
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <Label htmlFor="subscribe">Show subscribe box</Label>
                    <p className="text-xs text-muted-foreground">
                      Let readers sign up for email highlights without leaving the page
                    </p>
                  </div>
                  <Switch
                    id="subscribe"
                    checked={config.showSubscribe}
                    onCheckedChange={(checked) => setConfig(prev => ({ ...prev, showSubscribe: checked }))}
                  />
                </div>

                {/* Email frequency */}
                {config.showSubscribe && (
                  <div className="space-y-2">
                    <Label htmlFor="frequency">Email frequency</Label>
                    <Select
                      value={config.frequency}
                      onValueChange={(value: 'daily' | 'weekly') => setConfig(prev => ({ ...prev, frequency: value }))}
                    >
                      <SelectTrigger id="frequency">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="daily">Daily highlights</SelectItem>
                        <SelectItem value="weekly">Weekly briefing (includes what's on)</SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      What new sign-ups from this embed will receive.
                    </p>
                  </div>
                )}

                {shownContent !== 'stories' && (
                  <EventSourcePicker sources={eventSources} hidden={hiddenEventSources} onChange={setHiddenEventSources} />
                )}

                {/* Publications shown in this embed */}
                {availableSources.length > 1 && shownContent !== 'events' && (
                  <div className="space-y-3">
                    <div>
                      <Label>Publications</Label>
                      <p className="text-xs text-muted-foreground">
                        Choose which publications appear, and feature up to 3 at the top.
                      </p>
                    </div>
                    <div className="space-y-2 max-h-64 overflow-y-auto rounded-md border p-3">
                      {availableSources.map(source => {
                        const included = config.sources.includes(source.name);
                        const featured = config.featuredSources.includes(source.name);
                        return (
                          <div key={source.name} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                            <label className="flex min-w-0 items-center gap-2 text-sm cursor-pointer">
                              <Checkbox
                                checked={included}
                                onCheckedChange={() => toggleSource(source.name)}
                                aria-label={`Show stories from ${source.name}`}
                              />
                              <span className="break-all">{source.name}</span>
                              <span className="text-xs text-muted-foreground">({source.count})</span>
                            </label>
                            <div className="flex items-center gap-2">
                              <label className={`flex items-center gap-2 text-xs cursor-pointer ${included ? '' : 'opacity-40 pointer-events-none'}`}>
                                <Checkbox
                                  checked={featured}
                                  disabled={!included}
                                  onCheckedChange={() => toggleFeaturedSource(source.name)}
                                  aria-label={`Feature ${source.name}`}
                                />
                                <span>Feature</span>
                              </label>
                              {featured && (
                                <Select
                                  value={String(config.featuredDaysBySource[source.name] ?? 2)}
                                  onValueChange={(v) =>
                                    setConfig(prev => ({
                                      ...prev,
                                      featuredDaysBySource: { ...prev.featuredDaysBySource, [source.name]: Number(v) },
                                    }))
                                  }
                                >
                                  <SelectTrigger className="h-7 w-[92px] text-xs" aria-label={`Keep ${source.name} featured for`}>
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {[1, 2, 3, 4, 5].map(d => (
                                      <SelectItem key={d} value={String(d)}>
                                        {d} {d === 1 ? 'day' : 'days'}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    {config.sources.length === 0 && (
                      <p className="text-xs text-muted-foreground">
                        Nothing selected — the embed will show every publication.
                      </p>
                    )}
                    {config.featuredSources.length > 0 && (
                      <p className="text-xs text-muted-foreground">
                        Each featured publication keeps its top slot for the days you choose, then its stories move down into the main list.
                      </p>
                    )}
                  </div>
                )}


              </CardContent>
            </Card>

            {/* Embed code */}
            <Card>
              <CardHeader>
                <CardTitle>Embed Code</CardTitle>
                <CardDescription>
                  Copy and paste this code into your website's HTML
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="relative">
                  <pre className="bg-muted p-4 pt-12 rounded-lg text-sm whitespace-pre-wrap break-all font-mono">
                    {generateEmbedCode()}
                  </pre>
                  <Button
                    size="sm"
                    variant="secondary"
                    className="absolute top-2 right-2"
                    onClick={handleCopy}
                  >
                    {copied ? (
                      <>
                        <Check className="w-4 h-4 mr-1" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4 mr-1" />
                        Copy
                      </>
                    )}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Preview: always in view on wide screens, one tap away on phones */}
          <div ref={previewRef} className="min-w-0 space-y-4 scroll-mt-4 lg:sticky lg:top-6 lg:self-start">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Eye className="w-5 h-5" />
              <span className="font-medium">Preview</span>
            </div>
            
            <Tabs value={previewTheme} onValueChange={(v) => setPreviewTheme(v as 'light' | 'dark')} className="w-full">
              <TabsList className="mb-4">
                <TabsTrigger value="light">Light</TabsTrigger>
                <TabsTrigger value="dark">Dark</TabsTrigger>
              </TabsList>
              
              <TabsContent value="light">
                <div className="p-6 bg-white rounded-lg border" style={{ width: getPreviewWidth(), maxWidth: getPreviewMaxWidth() }}>
                  <LiveWidgetPreview attrs={previewAttrs('light')} title="Light preview" />
                </div>
              </TabsContent>
              
              <TabsContent value="dark">
                <div className="p-6 bg-zinc-900 rounded-lg border border-zinc-700" style={{ width: getPreviewWidth(), maxWidth: getPreviewMaxWidth() }}>
                  <LiveWidgetPreview attrs={previewAttrs('dark')} title="Dark preview" />
                </div>
              </TabsContent>
            </Tabs>
          </div>
        </div>
      </main>
      <PreviewJumpButton target={previewRef} />
    </div>
  );
}
