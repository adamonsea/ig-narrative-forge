import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { NotificationPreferencesModal } from './NotificationPreferencesModal';
import { IOSInstallModal } from './IOSInstallModal';
import { Mail, Sparkles, Plus, ArrowRight, Bell } from 'lucide-react';
import { READER_ONBOARDING_EXTRAS } from '@/lib/featureFlags';
import { useInstallPrompt } from '@/hooks/useInstallPrompt';

interface EndOfFeedFlowProps {
  topicName: string;
  topicId: string;
  topicSlug: string;
  topicIcon?: string | undefined;
}

export const EndOfFeedFlow = ({ topicName, topicId, topicSlug, topicIcon }: EndOfFeedFlowProps) => {
  const [showNotificationModal, setShowNotificationModal] = useState(false);
  const [showIOSModal, setShowIOSModal] = useState(false);
  const [step, setStep] = useState<'intro' | 'homescreen' | 'notifications'>('intro');
  const [installCount, setInstallCount] = useState(0);
  const [storiesToday, setStoriesToday] = useState(0);
  const { platform, isInstalled, canPromptNatively, promptInstall, recordDismiss, recordIOSInstructionsViewed, installAllowed, browserLinkAllowed } = useInstallPrompt(topicSlug, topicId);

  // Fetch stats for social proof and urgency
  useEffect(() => {
    const fetchStats = async () => {
      const { supabase } = await import('@/integrations/supabase/client');
      
      // Get install count
      const { data: installs } = await supabase.rpc('get_topic_install_count' as never, { p_topic_id: topicId } as never);
        setInstallCount(Number(installs || 0));

      // Get stories published today
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      
      const { data: topicArticles } = await supabase
        .from('topic_articles')
        .select('id')
        .eq('topic_id', topicId);
      
      const topicArticleIds = topicArticles?.map(a => a.id) || [];
      
      if (topicArticleIds.length > 0) {
        const { count } = await supabase
          .from('stories')
          .select('id', { count: 'exact', head: true })
          .in('topic_article_id', topicArticleIds)
          .eq('status', 'published')
          .gte('created_at', today.toISOString());
        
        setStoriesToday(count || 0);
      }
    };

    if (topicId && READER_ONBOARDING_EXTRAS) {
      fetchStats();
    }
  }, [topicId]);

  const handleAddToHomeScreen = async () => {
    if (platform === 'ios') {
      recordIOSInstructionsViewed();
      setShowIOSModal(true);
    } else if (canPromptNatively) {
      await promptInstall();
    }
    
    // Move to next step
    setStep('notifications');
  };

  const skipToNotifications = () => {
    recordDismiss();
    setStep('notifications');
  };

  const openNotificationModal = () => {
    setShowNotificationModal(true);
  };

  if (!READER_ONBOARDING_EXTRAS) {
    const canInstall = installAllowed && (platform === 'ios' || canPromptNatively);
    return (
      <>
        <div className="py-10 text-center space-y-4">
          <p className="text-lg text-foreground">That's everything for now. Get the next ones by email.</p>
          <Button onClick={openNotificationModal} size="lg" className="gap-2">
            <Mail className="w-4 h-4" />
            Get updates
          </Button>
          {canInstall && (
            <div>
              <Button variant="link"
                onClick={handleAddToHomeScreen}
                className="text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground"
              >
                Add {topicName} to your home screen
              </Button>
            </div>
          )}
          {browserLinkAllowed && <p className="text-base text-muted-foreground">Open in your browser to add {topicName} to your home screen</p>}
        </div>
        <NotificationPreferencesModal
          isOpen={showNotificationModal}
          onClose={() => setShowNotificationModal(false)}
          topicName={topicName}
          topicId={topicId}
          isFirstTimePrompt={true}
        />
        <IOSInstallModal
          isOpen={showIOSModal}
          onClose={() => setShowIOSModal(false)}
          topicName={topicName}
        />
      </>
    );
  }

  if (step === 'intro') {
    return (
      <>
        <Card className="p-8 text-center bg-gradient-to-br from-background to-muted/30 border-dashed">
          <div className="space-y-4">
            <div className="mx-auto w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center">
              <Sparkles className="w-8 h-8 text-primary" />
            </div>
            
            <div className="space-y-2">
              <h3 className="text-2xl font-bold">You're all caught up!</h3>
              <p className="text-muted-foreground max-w-md mx-auto">
                You've reached the end of our latest <strong>{topicName}</strong> content.
              </p>
            </div>

            <div className="pt-2">
              <Button 
                onClick={() => setStep('homescreen')}
                size="lg"
                className="gap-2"
              >
                Stay Connected
                <ArrowRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </Card>
      </>
    );
  }

  if (step === 'homescreen') {
    return (
      <Card className="p-8 text-center bg-gradient-to-br from-background to-muted/30 border-dashed">
        <div className="space-y-4">
          {topicIcon && (
            <img
              src={topicIcon}
              alt={`${topicName} icon`}
              className="w-16 h-16 rounded-lg object-cover mx-auto"
            />
          )}
          
          <div className="space-y-2">
            <h3 className="text-2xl font-bold">
              {installCount >= 50 ? `Join ${installCount} readers` : 'Add to Home Screen?'}
            </h3>
            <p className="text-muted-foreground max-w-md mx-auto">
              Get instant access to <strong>{topicName}</strong> with one tap from your home screen.
              {storiesToday > 0 && (
                <span className="block mt-1">
                  ⚡ {storiesToday} new {storiesToday === 1 ? 'story' : 'stories'} today
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
            <Button 
              onClick={handleAddToHomeScreen}
              size="lg"
              className="gap-2"
            >
              <Plus className="w-4 h-4" />
              Add to Home Screen
            </Button>
            <Button 
              variant="outline"
              onClick={skipToNotifications}
              size="lg"
            >
              Skip
            </Button>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <>
      <Card className="p-8 text-center bg-gradient-to-br from-background to-muted/30 border-dashed">
        <div className="space-y-4">
          <div className="mx-auto w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center">
            <Mail className="w-8 h-8 text-primary" />
          </div>
          
          <div className="space-y-2">
            <h3 className="text-2xl font-bold">Never miss an update</h3>
            <p className="text-muted-foreground max-w-md mx-auto">
              Choose how you'd like to stay informed about new <strong>{topicName}</strong> content.
            </p>
          </div>

          <div className="pt-2">
            <Button 
              onClick={openNotificationModal}
              size="lg"
              className="gap-2"
            >
              <Mail className="w-4 h-4" />
              Setup Notifications
            </Button>
          </div>

          <p className="text-xs text-muted-foreground">
            Instant, daily, or weekly - you choose
          </p>
        </div>
      </Card>

      <NotificationPreferencesModal
        isOpen={showNotificationModal}
        onClose={() => setShowNotificationModal(false)}
        topicName={topicName}
        topicId={topicId}
        isFirstTimePrompt={true}
      />

      <IOSInstallModal
        isOpen={showIOSModal}
        onClose={() => setShowIOSModal(false)}
        topicName={topicName}
      />
    </>
  );
};
