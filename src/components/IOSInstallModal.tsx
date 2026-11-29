import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Share, Ellipsis, SquarePlus } from 'lucide-react';

interface IOSInstallModalProps { isOpen: boolean; onClose: () => void; topicName: string }
export const IOSInstallModal = ({ isOpen, onClose, topicName }: IOSInstallModalProps) => (
  <Dialog open={isOpen} onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="feed-card sm:max-w-md" aria-describedby={undefined}>
      <DialogHeader><DialogTitle className="text-2xl leading-snug">Add {topicName} to your home screen</DialogTitle></DialogHeader>
      <ol className="space-y-6 py-4 text-lg leading-relaxed">
        <li className="flex items-center gap-3"><span>1.</span><span>Tap</span><Ellipsis className="h-7 w-7" aria-label="More" /><span>or</span><Share className="h-7 w-7" aria-label="Share" /></li>
        <li className="flex items-center gap-3"><span>2.</span><SquarePlus className="h-7 w-7 shrink-0" aria-hidden /><span>Add to Home Screen</span></li>
        <li className="flex items-center gap-3"><span>3.</span><span>Tap Add</span></li>
      </ol>
      <Button variant="outline" size="lg" onClick={onClose}>Done</Button>
    </DialogContent>
  </Dialog>
);
