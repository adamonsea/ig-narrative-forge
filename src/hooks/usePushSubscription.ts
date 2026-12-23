import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  browserEnv, currentKinds, feedFromPath, pushSupport, syncOnVisit, turnOff, turnOn,
  dropRootRegistration, feedRegistration, type PushEnv, type PushKind, type PushSupport,
} from "@/lib/feedPush";

const api = async (body: Record<string, unknown>) => {
  const { data, error } = await supabase.functions.invoke("save-push-subscription", { body });
  return error ? null : ((data ?? null) as Record<string, unknown> | null);
};

/** The browser side for one feed, or null when notifications can't work here. */
export function feedPushEnv(topicId: string | undefined, slug?: string | null): PushEnv | null {
  if (typeof window === "undefined" || !topicId) return null;
  const s = slug ?? feedFromPath(window.location.pathname);
  return s && pushSupport() === "ok" ? browserEnv(topicId, s, api) : null;
}

/** On a public, live feed page: this feed's own registration, the old "/" one removed, and one quiet renewal per visit. */
export async function visitFeed(topicId: string, slug: string): Promise<void> {
  if (pushSupport() !== "ok") return;
  try {
    await feedRegistration(slug);
    await dropRootRegistration();
    const once = `curatr_push_visit_${topicId}`;
    if (sessionStorage.getItem(once)) return;
    sessionStorage.setItem(once, "1");
    const env = feedPushEnv(topicId, slug);
    if (env) await syncOnVisit(env);
  } catch { /* a visit never breaks on notifications */ }
}

/** Thin hook over src/lib/feedPush.ts: this device's true state for one feed, and the two switches. */
export function usePushSubscription(topicId?: string, slug?: string) {
  const [support, setSupport] = useState<PushSupport | "unknown">("unknown");
  const [kinds, setKinds] = useState<PushKind[]>([]);
  const [blocked, setBlocked] = useState(false);
  const [busy, setBusy] = useState<PushKind | null>(null);
  const [error, setError] = useState<"save" | "unavailable" | "off" | null>(null);
  const env = useMemo(() => (support === "ok" ? feedPushEnv(topicId, slug) : null), [support, topicId, slug]);

  useEffect(() => {
    setSupport(pushSupport());
    setBlocked(typeof Notification !== "undefined" && Notification.permission === "denied");
  }, []);

  const refresh = useCallback(async () => {
    if (env) setKinds(await currentKinds(env).catch(() => []));
  }, [env]);

  const on = useCallback(async (kind: PushKind): Promise<boolean> => {
    if (!env) return false;
    setBusy(kind); setError(null);
    const r = await turnOn(env, kind).catch(() => ({ ok: false as const, why: "unavailable" as const }));
    setBusy(null);
    if (r.ok) { setKinds((k) => [...new Set([...k, kind])]); return true; }
    if (r.why === "blocked") setBlocked(Notification.permission === "denied"); else setError(r.why);
    return false;
  }, [env]);

  const off = useCallback(async (kind: PushKind): Promise<boolean> => {
    if (!env) return false;
    setBusy(kind); setError(null);
    const ok = await turnOff(env, kind).catch(() => false);
    setBusy(null);
    if (ok) setKinds((k) => k.filter((t) => t !== kind)); else setError("off");
    return ok;
  }, [env]);

  /** This device's proof, for the manager's test send. */
  const proof = useCallback(async () => {
    const sub = await env?.getSub();
    return sub ? { endpoint: sub.endpoint, auth: sub.auth } : null;
  }, [env]);

  return { support, isSupported: support === "ok", blocked, kinds, busy, error, refresh, turnOn: on, turnOff: off, subscribeToPush: on, proof };
}
