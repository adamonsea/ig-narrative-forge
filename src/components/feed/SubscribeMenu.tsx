import { useEffect, useState } from 'react';
import { Mail, ChevronDown, Calendar, CalendarDays, Layers, Bell } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { NotificationsPanel } from '@/components/feed/NotificationsPanel';
import { pushSupport } from '@/lib/feedPush';
import { NewsletterSignupModal, type SubscriptionFrequency } from '@/components/NewsletterSignupModal';

interface SubscribeMenuProps {
  topicName: string;
  topicId: string;
  showLabel?: boolean | undefined;
  showPulse?: boolean | undefined;
  className?: string | undefined;
  canManage?: boolean | undefined;
}

export const SubscribeMenu = ({
  topicName,
  topicId,
  showLabel = true,
  showPulse = false,
  className = '',
  canManage,
}: SubscribeMenuProps) => {
  const [panelOpen, setPanelOpen] = useState(false);
  // Hidden where the browser can't do notifications at all.
  const [canNotify, setCanNotify] = useState(false);
  useEffect(() => setCanNotify(pushSupport() !== 'unsupported'), []);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedFrequency, setSelectedFrequency] = useState<SubscriptionFrequency>('weekly');

  const handleSelectFrequency = (frequency: SubscriptionFrequency) => {
    setSelectedFrequency(frequency);
    setIsModalOpen(true);
  };

  const frequencyOptions = [
    { value: 'daily' as const, icon: Calendar, label: 'Daily' },
    { value: 'weekly' as const, icon: CalendarDays, label: 'Weekly' },
    { value: 'both' as const, icon: Layers, label: 'Both' },
  ];

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            className={`flex items-center gap-2 px-3 py-2 rounded-lg bg-muted hover:bg-muted/80 transition-all ${
              showPulse ? 'bg-primary/10 animate-pulse' : ''
            } ${className}`}
            aria-label="Subscribe options"
          >
            <Mail className={`w-4 h-4 transition-colors ${
              showPulse ? 'text-primary' : ''
            }`} />
            {showLabel && <span className="text-sm font-medium">Inbox</span>}
            <ChevronDown className="w-3 h-3 opacity-60" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56 z-[60]">
          {frequencyOptions.map((option) => (
            <DropdownMenuItem
              key={option.value}
              onClick={() => handleSelectFrequency(option.value)}
              className="cursor-pointer"
            >
              <option.icon className="w-4 h-4 mr-2" />
              <span className="font-medium">{option.label}</span>
            </DropdownMenuItem>
          ))}
          {canNotify && (
            <DropdownMenuItem onClick={() => setPanelOpen(true)} className="cursor-pointer">
              <Bell className="w-4 h-4 mr-2" />
              <span className="font-medium">Notifications</span>
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {panelOpen && <NotificationsPanel open onClose={() => setPanelOpen(false)} topicId={topicId} canManage={canManage} />}

      <NewsletterSignupModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        topicName={topicName}
        topicId={topicId}
        defaultFrequency={selectedFrequency}
      />
    </>
  );
};
