import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { usePushSubscription } from "@/hooks/usePushSubscription";
import { arrivalText, type PushKind } from "@/lib/feedPush";

interface Props { open: boolean; onClose: () => void; topicId: string; canManage?: boolean | undefined }

const ROWS: { kind: PushKind; label: string }[] = [{ kind: "daily", label: "Daily" }, { kind: "weekly", label: "Weekly" }];

/** The reader's one control for this feed's notifications on this device. */
export function NotificationsPanel({ open, onClose, topicId, canManage }: Props) {
  const push = usePushSubscription(topicId);
  const { refresh } = push;
  const [test, setTest] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  useEffect(() => { if (open) void refresh(); }, [open, refresh]);

  const sendTest = async () => {
    setTest("sending");
    const device = await push.proof();
    const { data, error } = device
      ? await supabase.functions.invoke("send-story-notification", { body: { topicId, notificationType: "test", device } })
      : { data: null, error: true };
    setTest(!error && (data as { sent?: number } | null)?.sent === 1 ? "sent" : "failed");
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>Notifications</DialogTitle></DialogHeader>
        {push.support === "ios-install" ? (
          <p className="text-base">Add this feed to your home screen first: tap Share, then Add to Home Screen.</p>
        ) : (
          <div className="space-y-2">
            {ROWS.map(({ kind, label }) => (
              <label key={kind} htmlFor={`push-${kind}`} className="flex min-h-11 cursor-pointer items-center justify-between gap-4">
                <span>
                  <span className="block text-base font-medium">{label}</span>
                  <span className="block text-sm opacity-80">{arrivalText(kind)}</span>
                </span>
                <Switch
                  id={`push-${kind}`}
                  checked={push.kinds.includes(kind)}
                  disabled={push.busy !== null || push.blocked}
                  onCheckedChange={(v) => { void (v ? push.turnOn(kind) : push.turnOff(kind)); }}
                />
              </label>
            ))}
            {push.blocked && <p role="alert" className="text-sm">Notifications are blocked. Allow them for this site in your browser settings.</p>}
            {push.error && <p role="alert" className="text-sm">{push.error === "off" ? "Couldn't turn off. Try again." : "Couldn't turn on. Try again."}</p>}
            {canManage && push.kinds.length > 0 && (
              <div className="flex min-h-11 items-center gap-3 pt-2">
                <button type="button" onClick={() => { void sendTest(); }} disabled={test === "sending"} className="min-h-11 rounded-lg border border-current/30 px-4 text-base font-medium">
                  Send a test
                </button>
                <span role="status" className="text-sm">{test === "sent" ? "Sent" : test === "failed" ? "Couldn't send" : ""}</span>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
