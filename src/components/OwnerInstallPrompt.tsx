import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { bootstrapInstallPrompt, type NativeInstallEvent } from "@/lib/installPrompt";

const OWNER_MANIFEST = "/manifest.json";
const DISMISS_KEY = "curatr-owner-install-dismissed";

/** The owner app only, and only while this browser has offered its native install. */
export function OwnerInstallPrompt() {
  const { user } = useAuth();
  const [offered, setOffered] = useState<NativeInstallEvent | null>(null);

  useEffect(() => {
    bootstrapInstallPrompt();
    const update = () => {
      if (!user) { setOffered(null); return; }
      let dismissed = false;
      try { dismissed = localStorage.getItem(DISMISS_KEY) === "1"; } catch { /* Storage is optional. */ }
      const store = window.__curatrInstall;
      const active = document.head.querySelector('link[rel="manifest"]')?.getAttribute("href") ?? null;
      setOffered(!dismissed && !store?.installed && !store?.prompting && active === OWNER_MANIFEST
        && store?.eventManifest === OWNER_MANIFEST ? store.event : null);
    };
    update();
    window.addEventListener("curatr-install-change", update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener("curatr-install-change", update);
      window.removeEventListener("storage", update);
    };
  }, [user]);

  const dismiss = () => {
    try { localStorage.setItem(DISMISS_KEY, "1"); } catch { /* Hide for this view if storage is unavailable. */ }
    setOffered(null);
  };

  const add = async () => {
    const store = window.__curatrInstall;
    const event = store?.event;
    if (!store || !event || event !== offered) return;
    store.event = null;
    store.eventManifest = null;
    store.prompting = true;
    window.dispatchEvent(new Event("curatr-install-change"));
    try {
      await event.prompt();
      await event.userChoice;
    } catch { /* The browser has consumed or refused this offer. */ }
    finally {
      store.prompting = false;
      window.dispatchEvent(new Event("curatr-install-change"));
    }
  };

  if (!user || !offered) return null;
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-border px-4 py-1">
      <Button variant="ghost" className="h-11 min-h-11 flex-1 justify-start px-2 text-sm font-normal" onClick={() => void add()}>
        Add Curatr to your home screen
      </Button>
      <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label="Dismiss" title="Dismiss" onClick={dismiss}>
        <X className="h-4 w-4" aria-hidden />
      </Button>
    </div>
  );
}
