import { useEffect, useRef, useState } from 'react';
import { X, Plus, Smartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { IOSInstallModal } from '../IOSInstallModal';
import { supabase } from '@/integrations/supabase/client';
import { useInstallPrompt } from '@/hooks/useInstallPrompt';

interface InlinePWACardProps {
  topicName: string;
  topicSlug: string;
  topicIcon?: string | undefined;
  storiesScrolledPast: number;
}

export const InlinePWACard = ({ 
  topicName, 
  topicSlug, 
  topicIcon,
  storiesScrolledPast 
}: InlinePWACardProps) => {
  const { platform, isInstalled, canPromptNatively, promptInstall, recordDismiss,
    recordIOSInstructionsViewed, dismissCount, hasAcceptedInstall } = useInstallPrompt(topicSlug);
  const isIOS = platform === 'ios';
  const [showIOSModal, setShowIOSModal] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [appearances, setAppearances] = useState(0);
  const [visible, setVisible] = useState(false);
  const [loadedSlug, setLoadedSlug] = useState<string | null>(null);
  const appearanceTracked = useRef(false);
  const [installCount, setInstallCount] = useState(0);

  const STORIES_BEFORE_FIRST = 5;
  const STORIES_BETWEEN = 10;
  const MAX_APPEARANCES = 3;

  useEffect(() => {
    setDismissed(false);
    setVisible(false);
    appearanceTracked.current = false;
    let storedAppearances = 0;
    try {
      storedAppearances = Number(localStorage.getItem(`a2hs-appearances-${topicSlug}`) || 0);
    } catch { /* Storage may be unavailable. */ }
    setAppearances(Number.isFinite(storedAppearances) ? Math.max(0, storedAppearances) : 0);
    setLoadedSlug(topicSlug);

    // Retain the existing social-proof query, separate from install handling.
    let cancelled = false;
    const fetchStats = async () => {
      const { data: topicData } = await supabase.from('topics').select('id').eq('slug', topicSlug).single();
      if (topicData?.id) {
        const { data: installs } = await supabase.rpc('get_topic_install_count' as never, { p_topic_id: topicData.id } as never);
        if (!cancelled) setInstallCount(Number(installs || 0));
      }
    };
    void fetchStats();
    return () => { cancelled = true; };
  }, [topicSlug]);

  const targetStoryCount = STORIES_BEFORE_FIRST + (appearances * STORIES_BETWEEN);
  const eligible = loadedSlug === topicSlug && !dismissed && !isInstalled &&
    !hasAcceptedInstall && dismissCount < 3 && (canPromptNatively || isIOS);
  const shouldShow = eligible && (visible ||
    (storiesScrolledPast >= targetStoryCount && appearances < MAX_APPEARANCES));

  useEffect(() => {
    if (!shouldShow || appearanceTracked.current || storiesScrolledPast < targetStoryCount) return;
    appearanceTracked.current = true;
    setVisible(true);
    const next = appearances + 1;
    setAppearances(next);
    try { localStorage.setItem(`a2hs-appearances-${topicSlug}`, String(next)); } catch { /* Storage may be unavailable. */ }
  }, [shouldShow, storiesScrolledPast, targetStoryCount, appearances, topicSlug]);

  const handleDismiss = () => {
    setDismissed(true);
    recordDismiss();
  };

  const handleInstallClick = async () => {
    await promptInstall();
    // A native cancellation is already counted once by the shared hook.
    setDismissed(true);
  };

  const handleIOSClick = () => {
    setShowIOSModal(true);
    recordIOSInstructionsViewed();
  };

  if (!shouldShow) return null;

  return (
    <>
      <Card className="relative overflow-hidden border bg-gradient-to-r from-primary/5 to-primary/10">
        <button
          onClick={handleDismiss}
          className="absolute top-3 right-3 p-1 rounded-full hover:bg-accent transition-colors z-10"
          aria-label="Dismiss"
        >
          <X className="h-4 w-4 text-muted-foreground" />
        </button>

        <div className="p-4 flex items-center gap-4">
          {topicIcon ? (
            <img
              src={topicIcon}
              alt={`${topicName} icon`}
              className="w-12 h-12 rounded-xl object-cover flex-shrink-0 shadow-sm"
            />
          ) : (
            <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center flex-shrink-0">
              <Smartphone className="w-6 h-6 text-primary" />
            </div>
          )}

          <div className="flex-1 min-w-0">
            <p className="font-medium text-sm text-foreground mb-0.5">
              {installCount >= 50 
                ? `Join ${installCount} readers` 
                : "Add to Home Screen"}
            </p>
            <p className="text-xs text-muted-foreground">
              Quick access with one tap
            </p>
          </div>

          {isIOS ? (
            <Button
              onClick={handleIOSClick}
              size="sm"
              variant="outline"
              className="flex-shrink-0"
            >
              <Plus className="w-4 h-4 mr-1" />
              Add
            </Button>
          ) : canPromptNatively ? (
            <Button
              onClick={handleInstallClick}
              size="sm"
              className="flex-shrink-0"
            >
              <Plus className="w-4 h-4 mr-1" />
              Add
            </Button>
          ) : null}
        </div>
      </Card>

      <IOSInstallModal
        isOpen={showIOSModal}
        onClose={() => setShowIOSModal(false)}
        topicName={topicName}
      />
    </>
  );
};
