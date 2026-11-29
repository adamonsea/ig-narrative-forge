import { useEffect, useState } from 'react';
import { X, Plus, Smartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { IOSInstallModal } from '../IOSInstallModal';
import { supabase } from '@/integrations/supabase/client';
import { useInstallPrompt } from '@/hooks/useInstallPrompt';

interface InlinePWACardProps {
  topicName: string;
  topicSlug: string;
  topicId?: string | undefined;
  topicIcon?: string | undefined;
  followOnOnly?: boolean | undefined;
}

export const InlinePWACard = ({ topicName, topicSlug, topicId, topicIcon, followOnOnly = false }: InlinePWACardProps) => {
  const install = useInstallPrompt(topicSlug, topicId);
  const [visible, setVisible] = useState(false);
  const [followOn, setFollowOn] = useState(false);
  const [showIOSModal, setShowIOSModal] = useState(false);
  const [installCount, setInstallCount] = useState(0);

  useEffect(() => {
    if (!install.cardEligible || visible) return;
    if (install.postSignup !== followOnOnly) return;
    const signup = install.postSignup;
    if (install.claimAppearance()) { setFollowOn(signup); setVisible(true); }
  }, [install.cardEligible, install.postSignup, install.claimAppearance, visible, followOnOnly]);

  useEffect(() => {
    if (!visible || !topicId) return;
    let cancelled = false;
    void supabase.rpc('get_topic_install_count' as never, { p_topic_id: topicId } as never)
      .then(({ data }) => { if (!cancelled) setInstallCount(Number(data || 0)); });
    return () => { cancelled = true; };
  }, [visible, topicId]);

  const dismiss = () => { setVisible(false); setShowIOSModal(false); install.recordDismiss(); };
  const add = async () => {
    if (install.platform === 'ios') {
      install.recordIOSInstructionsViewed(); setShowIOSModal(true);
    } else {
      await install.promptInstall(); setVisible(false);
    }
  };
  const show = visible && install.installAllowed && (!install.promptOpen || followOn || showIOSModal);
  const content = (
    <section aria-label="Home screen install" className="feed-card relative rounded-xl border border-feed-toggle-border p-6 space-y-4">
      <Button variant="ghost" size="icon" className="absolute right-2 top-2 h-11 w-11" aria-label="Dismiss" title="Dismiss" onClick={dismiss}><X className="h-5 w-5" /></Button>
      {topicIcon ? <img src={topicIcon} alt="" className="h-16 w-16 object-contain" /> : <Smartphone className="h-12 w-12" aria-hidden />}
      <h3 className="pr-8 text-2xl font-semibold leading-snug">{followOn ? 'Add it to your home screen too' : `Add ${topicName} to your home screen`}</h3>
      {installCount >= 50 && <p className="text-lg">Join {installCount} readers</p>}
      <Button variant="outline" size="lg" className="gap-2 text-lg" disabled={install.platform === 'android-native' && !install.canPromptNatively} onClick={add}><Plus className="h-5 w-5" />Add</Button>
    </section>
  );
  return <>
    {show && !followOn && content}
    <Dialog open={show && followOn && !showIOSModal} onOpenChange={open => { if (!open) dismiss(); }}>
      <DialogContent className="feed-card max-w-md p-0" hideCloseButton aria-describedby={undefined}>
        <DialogTitle className="sr-only">Add it to your home screen too</DialogTitle>{content}
      </DialogContent>
    </Dialog>
    <IOSInstallModal isOpen={showIOSModal} onClose={dismiss} topicName={topicName} />
  </>;
};
