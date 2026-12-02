import { Gamepad2, Layers, ChevronDown } from 'lucide-react';
import { useNavigate } from '@/lib/router-compat';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

interface PlayModeMenuProps {
  slug: string;
  showPulse?: boolean | undefined;
  showLabel?: boolean | undefined;
  className?: string | undefined;
  /** Swipe (Play mode) switched on in the feed's Extras. */
  playEnabled?: boolean | undefined;
  /** Sift switched on in the feed's Extras. */
  siftEnabled?: boolean | undefined;
}

/** Play and Sift live under the feed's own address, so home-screen apps keep them in-app. */
export const playPath = (slug: string) => `/@${slug}/play`;
export const siftPath = (slug: string) => `/@${slug}/sift`;

export const PlayModeMenu = ({
  slug,
  showPulse = false,
  showLabel = true,
  className = '',
  playEnabled = false,
  siftEnabled = false,
}: PlayModeMenuProps) => {
  const navigate = useNavigate();
  if (!playEnabled && !siftEnabled) return null;

  const base = `flex items-center gap-2 px-3 py-2 rounded-lg bg-muted hover:bg-muted/80 transition-all ${
    showPulse ? 'bg-primary/10 animate-pulse' : ''
  } ${className}`;
  const iconCls = `w-4 h-4 transition-colors ${showPulse ? 'text-primary' : ''}`;

  // Only one switched on: a single button straight to it
  if (!playEnabled || !siftEnabled) {
    const isPlay = playEnabled;
    const Icon = isPlay ? Gamepad2 : Layers;
    const label = isPlay ? 'Play' : 'Sift';
    return (
      <button onClick={() => navigate(isPlay ? playPath(slug) : siftPath(slug))} className={base} aria-label={label}>
        <Icon className={iconCls} />
        {showLabel && <span className="text-sm font-medium">{label}</span>}
      </button>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className={base} aria-label="Play mode options">
          <Gamepad2 className={iconCls} />
          {showLabel && <span className="text-sm font-medium">Play</span>}
          <ChevronDown className="w-3 h-3 opacity-60" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-48 z-[60]">
        <DropdownMenuItem onClick={() => navigate(playPath(slug))} className="cursor-pointer">
          <Gamepad2 className="w-4 h-4 mr-2" />
          <div className="flex flex-col">
            <span className="font-medium">Swipe</span>
            <span className="text-xs text-muted-foreground">Swipe through stories</span>
          </div>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => navigate(siftPath(slug))} className="cursor-pointer">
          <Layers className="w-4 h-4 mr-2" />
          <div className="flex flex-col">
            <span className="font-medium">Sift</span>
            <span className="text-xs text-muted-foreground">Browse the photo pile</span>
          </div>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
