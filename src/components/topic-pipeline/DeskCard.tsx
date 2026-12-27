import { Fragment, useState, type ReactNode } from "react";
import { Check, ChevronDown, Loader2, Newspaper, Pin, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { InlineError } from "@/components/ui/editorial";
import { PIN_LENGTHS, pinTimeLeft } from "@/lib/storyPin";
import { cn } from "@/lib/utils";
import type { SendDestination, StorySent } from "@/lib/slackRules";
import { sentTime } from "@/lib/storySend";

const isTouch = () => typeof window !== "undefined" && window.matchMedia?.("(hover: none)").matches;

/** Joins the parts of a card's one quiet line with a middle dot, skipping empty parts. */
export function MetaLine({ parts }: { parts: ReactNode[] }) {
  const shown = parts.filter((p) => p !== null && p !== undefined && p !== false && p !== "");
  return (
    <>
      {shown.map((p, i) => (
        <Fragment key={i}>
          {i > 0 && <span aria-hidden="true">·</span>}
          {typeof p === "string" ? <span className="truncate">{p}</span> : p}
        </Fragment>
      ))}
    </>
  );
}

interface DeskCardProps {
  title: string;
  thumbnailUrl?: string | null | undefined;
  thumbClassName?: string | undefined;
  thumbTitle?: string | undefined;
  /** Badges that are true right now (Rising, Scheduled, Ready…), shown before the quiet line. */
  badges?: ReactNode | undefined;
  /** The one quiet line under the headline. */
  meta: ReactNode;
  /** Give the quiet line the card's full width, below the visual and headline. */
  wideMeta?: boolean | undefined;
  /** At most two actions, shown on hover (or on the first tap on touch screens). */
  actions: ReactNode;
  /** Keep the actions showing (e.g. while one is running). */
  keepActions?: boolean | undefined;
  /** Actions always showing on their own row (items waiting on the owner). */
  pinActions?: boolean | undefined;
  /** Click to open the item (e.g. its drawer). Without it the card only reveals its actions. */
  onOpen?: () => void;
  /** Replaces the thumbnail, e.g. an event's date tile. */
  visual?: ReactNode | undefined;
  /** Faded, for items that rank below the rest. */
  faded?: boolean | undefined;
  /** Something before the thumbnail, e.g. a selection tick box. */
  leading?: ReactNode | undefined;
  /** Something under the quiet line, e.g. the similar-reports fold. */
  footer?: ReactNode | undefined;
  className?: string | undefined;
  id?: string | undefined;
}

/** A calm Desk card: at rest a thumbnail, headline and one quiet line; actions on hover; click to open. */
export function DeskCard({
  title, thumbnailUrl, thumbClassName, thumbTitle, badges, meta, wideMeta, actions, keepActions, pinActions, onOpen, visual, faded, leading, footer, className, id,
}: DeskCardProps) {
  const [revealed, setRevealed] = useState(false);
  const [thumbFailed, setThumbFailed] = useState(false);

  const handleBodyClick = () => {
    if (!onOpen || (isTouch() && !revealed)) {
      setRevealed(true);
      return;
    }
    onOpen();
  };

  return (
    <div
      id={id}
      tabIndex={-1}
      data-revealed={revealed || keepActions ? "true" : "false"}
      onBlur={(e) => {
        const next = e.relatedTarget as Element | null;
        if (e.currentTarget.contains(next)) return;
        // Focus moving into a card's open menu (rendered elsewhere on the page) must not hide its actions.
        if (next?.closest?.('[role="menu"],[data-radix-popper-content-wrapper]')) return;
        setRevealed(false);
      }}
      className={cn(
        "desk-card group relative rounded-xl border border-border bg-card outline-none transition-[box-shadow,opacity] duration-200 hover:shadow-md",
        faded && "opacity-60 hover:opacity-100 focus-within:opacity-100",
        pinActions && "desk-card-pinned",
        className,
      )}
    >
      <div className={cn(
        "items-start gap-3 p-3",
        wideMeta ? "grid grid-cols-[auto_minmax(0,1fr)] gap-y-1" : "flex",
        onOpen && "cursor-pointer",
      )} onClick={handleBodyClick}>
        {leading}
        {visual ? visual : thumbnailUrl && !thumbFailed ? (
          <img
            src={thumbnailUrl}
            alt=""
            width={64}
            height={64}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setThumbFailed(true)}
            title={thumbTitle}
            className={cn("h-16 w-16 shrink-0 rounded-lg object-cover", thumbClassName)}
          />
        ) : (
          <div
            title={thumbTitle}
            className={cn("flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground", thumbClassName)}
            aria-hidden="true"
          >
            <Newspaper className="h-5 w-5" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          {onOpen ? (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onOpen(); }}
              className="line-clamp-2 rounded text-left text-lg font-semibold leading-snug text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {title}
            </button>
          ) : (
            <p className="line-clamp-2 text-lg font-semibold leading-snug text-foreground">{title}</p>
          )}
          {(!wideMeta || badges) && (
            <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
              {badges}
              {!wideMeta && meta}
            </div>
          )}
          {footer}
        </div>
        {wideMeta && <div className="col-span-2 min-w-0 text-sm text-muted-foreground">{meta}</div>}
      </div>
      <div
        className="desk-card-actions"
        onClick={(e) => e.stopPropagation()}
      >
        {actions}
      </div>
    </div>
  );
}

/** Small true-right-now badge (Rising, Scheduled, Ready, Draft, Failed). */
export function DeskBadge({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "primary" | "pop" | "warning" | "destructive" | "own" }) {
  const tones: Record<string, string> = {
    muted: "bg-muted text-muted-foreground",
    primary: "bg-primary/10 text-primary",
    pop: "text-pop",
    warning: "bg-attention-soft text-attention-foreground",
    destructive: "bg-destructive/10 text-destructive",
    own: "bg-mint-soft text-foreground",
  };
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-sm font-medium", tones[tone])}>{children}</span>;
}

/**
 * The quick spike on every story card: a small, quiet icon kept apart from the main action
 * (first in the row, gap after it) so it is fast to reach but hard to hit by mistake.
 * Undo comes from the toast the handler shows.
 */
export function SpikeButton({ label = "Skip", onClick, disabled }: { label?: string | undefined; onClick: () => void; disabled?: boolean | undefined }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          disabled={disabled}
          onClick={(e) => { e.stopPropagation(); onClick(); }}
          className="relative mr-3 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors after:absolute after:-inset-1 after:content-[''] hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/** Quick pin durations stay beside the card; every change uses the guarded owner action. */
export function PinButton({ pinned = false, pinnedUntil, onPin, disabled, busy }: {
  pinned?: boolean | undefined;
  pinnedUntil?: string | undefined;
  onPin: (hours: number) => Promise<void>;
  disabled?: boolean | undefined;
  busy?: boolean | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const label = pinned ? "Change pin" : "Pin to top";
  const pending = busy || saving;
  const choose = async (hours: number) => {
    setSaving(true);
    setError(false);
    try {
      await onPin(hours);
      setOpen(false);
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Popover open={open} onOpenChange={(next) => { if (!pending) { setOpen(next); setError(false); } }}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={label}
              aria-pressed={pinned}
              disabled={disabled || pending}
              onClick={(e) => e.stopPropagation()}
              className={cn(
                "ml-3 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
                pinned ? "bg-mint-soft text-pop hover:bg-mint-soft" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Pin className={cn("h-4 w-4", pinned && "fill-current")} aria-hidden="true" />
            </button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
      <PopoverContent side="top" align="end" aria-label="Pin duration" className="w-72 max-w-[calc(100vw-32px)] rounded-xl border-border space-y-3" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            {pinned && pinnedUntil ? `Pinned · ${pinTimeLeft(pinnedUntil)}` : "Pin for"}
          </p>
          {pinned && <Button variant="ghost" size="sm" disabled={pending} onClick={() => void choose(0)}>Unpin</Button>}
        </div>
        <div className="grid grid-cols-3 gap-2" aria-busy={pending}>
          {PIN_LENGTHS.map(({ hours, label: durationLabel }) => (
            <Button key={hours} variant="outline" className="h-11 rounded-full text-base" aria-label={durationLabel} disabled={pending} onClick={() => void choose(hours)}>
              {hours < 48 ? `${hours}h` : `${hours / 24}d`}
            </Button>
          ))}
        </div>
        {pending && <p role="status" className="text-sm text-muted-foreground">Saving</p>}
        {error && <InlineError message="Couldn't change the pin. Choose a time to try again." />}
      </PopoverContent>
    </Popover>
  );
}

/**
 * Send a published story somewhere by hand. A general list of destinations (Slack channels today; reader alerts and
 * other channels join it later). Each place takes a story once: one it has already gone to shows a tick and the time.
 */
export function SendButton({ destinations, sent, waiting, onSend }: {
  destinations: SendDestination[];
  /** Where this story has already gone. */
  sent: StorySent[];
  /** Destinations this story is on its way to, held for its picture. */
  waiting?: string[] | undefined;
  onSend: (destinationId: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!destinations.length) return null;
  const choose = async (id: string) => {
    setSending(id);
    setError(null);
    try { await onSend(id); } catch (e) { setError(e instanceof Error && e.message ? e.message : "Not sent. Try again."); } finally { setSending(null); }
  };
  return (
    <Popover open={open} onOpenChange={(next) => { if (!sending) { setOpen(next); setError(null); } }}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label="Send"
              onClick={(e) => e.stopPropagation()}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>Send</TooltipContent>
      </Tooltip>
      <PopoverContent side="top" align="end" aria-label="Send this story" className="w-80 max-w-[calc(100vw-32px)] space-y-2 rounded-xl border-border" onClick={(e) => e.stopPropagation()}>
        <p className="text-sm text-muted-foreground">Send to</p>
        <ul className="space-y-1" aria-busy={Boolean(sending)}>
          {destinations.map((d) => {
            const was = sent.find((x) => x.destinationId === d.id);
            const held = !was && Boolean(waiting?.includes(d.id));
            return (
              <li key={d.id}>
                <button
                  type="button"
                  disabled={Boolean(sending) || Boolean(was) || held}
                  onClick={() => void choose(d.id)}
                  className="grid min-h-11 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 rounded-lg px-3 py-2 text-left text-base transition-colors hover:bg-muted focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none"
                >
                  <span className={cn("truncate", (was || held) && "text-muted-foreground")}>{d.label}</span>
                  {was ? <Check className="h-4 w-4 text-pop" aria-hidden="true" /> : sending === d.id ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden="true" /> : null}
                  {was && <span className="col-span-2 text-sm text-muted-foreground">Already sent {sentTime(was.at)}</span>}
                  {held && <span role="status" className="col-span-2 text-sm text-muted-foreground">Sending when the picture is ready</span>}
                </button>
              </li>
            );
          })}
        </ul>
        {sending && <p role="status" className="text-sm text-muted-foreground">Sending</p>}
        {error && <InlineError message={error} />}
      </PopoverContent>
    </Popover>
  );
}

/**
 * The one positive action on a story card: Publish, with a small ▾ for "Publish without picture".
 * Still one control in the card's two-action budget; the menu holds the rarer variants.
 * Without `onPublishWithoutPicture` it's a plain Publish button.
 */
export function PublishSplitButton({
  label = "Publish", withoutPictureLabel = "Publish without picture", icon, onPublish, onPublishWithoutPicture, busy, disabled,
}: {
  label?: string | undefined;
  /** Menu wording for the no-picture variant, e.g. "Add to queue without picture". */
  withoutPictureLabel?: string | undefined;
  icon?: ReactNode | undefined;
  onPublish: () => void;
  onPublishWithoutPicture?: (() => void) | undefined;
  busy?: boolean | undefined;
  disabled?: boolean | undefined;
}) {
  const off = disabled || busy;
  return (
    <div className="inline-flex items-center">
      <Button
        size="sm"
        onClick={(e) => { e.stopPropagation(); onPublish(); }}
        disabled={off}
        className={cn(onPublishWithoutPicture && "rounded-r-none")}
      >
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : icon}
        {label}
      </Button>
      {onPublishWithoutPicture && (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button
              size="sm"
              disabled={off}
              aria-label="More options"
              title="More options"
              onClick={(e) => e.stopPropagation()}
              className="min-w-11 rounded-l-none border-l border-primary-foreground/25 px-3"
            >
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
            <DropdownMenuItem className="min-h-11" onSelect={() => onPublish()}>{label}</DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" onSelect={() => onPublishWithoutPicture()}>{withoutPictureLabel}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}

/** Quiet shelf label inside a Desk pool (e.g. "Awaiting review · 4"), with room for one small tool on the right. */
export function ShelfLabel({ id, children, tool }: { id?: string; children: ReactNode; tool?: ReactNode }) {
  return (
    <div className="flex min-h-9 items-center gap-2">
      <h4 id={id} className="text-sm font-medium text-muted-foreground">{children}</h4>
      {tool ? <div className="ml-auto">{tool}</div> : null}
    </div>
  );
}
