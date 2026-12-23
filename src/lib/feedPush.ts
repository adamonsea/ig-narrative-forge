/**
 * Reader notifications in the browser: one module, used by the Notifications panel, the email
 * sign-up tick box and the feed page. Rules here are pure and tested (src/test/feedPush.test.ts);
 * the browser parts are in browserEnv().
 *
 * - Each feed has its own registration of /sw.js with scope /@handle, the manifest's scope, so
 *   Android files a notification under that feed's installed app. Never navigator.serviceWorker.ready.
 * - The public key comes only from save-push-subscription (action "key").
 * - A visit never unsubscribes a device. The browser never reads or writes sign-up rows itself.
 * - "On" is shown only after the server confirms the save; a failed save is undone.
 */
export type PushKind = "daily" | "weekly";
export interface Proof { endpoint: string; auth: string }
/** A browser subscription, reduced to what the rules need. `key` is the public key it was made with. */
export interface Sub { endpoint: string; auth: string; key: string | null; json: unknown }
export interface Remembered extends Proof { types: PushKind[] }

export interface PushEnv {
  permission(ask: boolean): Promise<NotificationPermission>;
  key(): Promise<string | null>;
  getSub(): Promise<Sub | null>;
  subscribe(key: string): Promise<Sub>;
  unsubscribe(sub: Sub): Promise<void>;
  save(kind: PushKind, sub: Sub, previous?: Proof): Promise<boolean>;
  status(proof: Proof): Promise<PushKind[] | null>;
  off(kind: PushKind, proof: Proof): Promise<boolean>;
  recall(): Remembered | null;
  remember(r: Remembered | null): void;
}

export const feedScope = (slug: string) => `/@${slug}`;
export const feedIcon = (slug: string) => `/@${slug}/install-icon-192.png`;
export const rememberKey = (topicId: string) => `curatr_push_${topicId}`;

/** The feed a page address belongs to, at /@handle or the old /feed/handle. */
export function feedFromPath(pathname: string): string | null {
  const m = /^\/(?:@|feed\/)([^/?#]+)/.exec(pathname);
  return m?.[1] && m[1] !== "topic" ? m[1] : null;
}

const proofOf = (s: Proof): Proof => ({ endpoint: s.endpoint, auth: s.auth });
/** Unknown key (the browser doesn't say) counts as the same: never renew on a doubt. */
const sameKey = (sub: Sub, key: string) => sub.key == null || sub.key === key;
const kinds = (v: unknown): PushKind[] => (Array.isArray(v) ? v.filter((t): t is PushKind => t === "daily" || t === "weekly") : []);

/** What this device truly has on for this feed, from the server. */
export async function currentKinds(env: PushEnv): Promise<PushKind[]> {
  const sub = await env.getSub();
  if (!sub) return [];
  return kinds(await env.status(proofOf(sub)));
}

export type VisitResult = "idle" | "same" | "renewed" | "failed";

/**
 * On a visit: if this feed's subscription was made with a different key, or the browser changed
 * its address, renew it and save it with `previous`. Same key: do nothing at all.
 */
export async function syncOnVisit(env: PushEnv): Promise<VisitResult> {
  if ((await env.permission(false)) !== "granted") return "idle";
  let sub = await env.getSub();
  const remembered = env.recall();
  if (!sub && !remembered?.types.length) return "idle";
  const key = await env.key();
  if (!key) return "idle";
  if (sub && sameKey(sub, key) && (!remembered || remembered.endpoint === sub.endpoint)) return "same";
  const on = remembered?.types.length ? remembered.types : sub ? kinds(await env.status(proofOf(sub))) : [];
  if (!on.length) return "idle";
  const previous = remembered ? proofOf(remembered) : proofOf(sub!);
  if (sub && !sameKey(sub, key)) { await env.unsubscribe(sub); sub = null; }
  sub ??= await env.subscribe(key);
  let ok = true;
  for (const k of on) ok = (await env.save(k, sub, previous)) && ok;
  if (ok) env.remember({ ...proofOf(sub), types: on });
  return ok ? "renewed" : "failed";
}

export type OnResult = { ok: true } | { ok: false; why: "blocked" | "unavailable" | "save" };

/** The reader turned a switch on. The permission question is asked here and nowhere else. */
export async function turnOn(env: PushEnv, kind: PushKind): Promise<OnResult> {
  if ((await env.permission(true)) !== "granted") return { ok: false, why: "blocked" };
  const key = await env.key();
  if (!key) return { ok: false, why: "unavailable" };
  let sub = await env.getSub();
  let previous: Proof | undefined;
  let made = false;
  try {
    if (sub && !sameKey(sub, key)) { previous = proofOf(sub); await env.unsubscribe(sub); sub = null; }
    if (!sub) { sub = await env.subscribe(key); made = true; }
  } catch { return { ok: false, why: "unavailable" }; }
  const had = env.recall()?.types ?? [];
  if (!(await env.save(kind, sub, previous))) {
    // Not confirmed by the server: undo what this press made, so the browser and server agree.
    if (made && !had.length) { await env.unsubscribe(sub).catch(() => {}); env.remember(null); }
    return { ok: false, why: "save" };
  }
  env.remember({ ...proofOf(sub), types: [...new Set([...had, kind])] });
  return { ok: true };
}

/** The reader turned a switch off. Works at once; the browser subscription stays for the other switch. */
export async function turnOff(env: PushEnv, kind: PushKind): Promise<boolean> {
  const sub = await env.getSub();
  if (!sub) { env.remember(null); return true; }
  if (!(await env.off(kind, proofOf(sub)))) return false;
  const left = (env.recall()?.types ?? []).filter((t) => t !== kind);
  env.remember(left.length ? { ...proofOf(sub), types: left } : null);
  return true;
}

/** The real jobs: daily 09:05 UTC, weekly Sunday 09:10 UTC. */
export const PUSH_JOBS = { daily: { hour: 9, minute: 5 }, weekly: { hour: 9, minute: 10, weekday: 0 } } as const;

/** When it arrives, in the reader's own time: "About 9am", "Sundays, about 10am". */
export function arrivalText(kind: PushKind, now: Date = new Date(), timeZone?: string): string {
  const job = PUSH_JOBS[kind];
  const at = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), job.hour, job.minute));
  if (kind === "weekly") at.setUTCDate(at.getUTCDate() + ((7 - at.getUTCDay()) % 7));
  const tz = timeZone ? { timeZone } : {};
  const parts = new Intl.DateTimeFormat("en-GB", { hour: "numeric", minute: "numeric", hour12: false, ...tz }).formatToParts(at);
  const num = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const h = (num("hour") + (num("minute") >= 30 ? 1 : 0)) % 24;
  const clock = h === 0 ? "midnight" : h === 12 ? "midday" : h < 12 ? `${h}am` : `${h - 12}pm`;
  if (kind === "daily") return `About ${clock}`;
  const day = new Intl.DateTimeFormat("en-GB", { weekday: "long", ...tz }).format(at);
  return `${day}s, about ${clock}`;
}

export type PushSupport = "ok" | "ios-install" | "unsupported";

/** iPhone and iPad only allow notifications for a feed on the home screen. */
export function pushSupport(): PushSupport {
  if (typeof window === "undefined" || typeof navigator === "undefined") return "unsupported";
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const installed = window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  if (ios && !installed) return "ios-install";
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window ? "ok" : "unsupported";
}

const b64 = (buf: ArrayBuffer | null) => {
  if (!buf) return null;
  let s = "";
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const bytes = (key: string) => {
  const raw = atob(key.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (key.length % 4)) % 4));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
};

/** This feed's own registration, made if needed. The only place /sw.js is registered. */
export function feedRegistration(slug: string): Promise<ServiceWorkerRegistration> {
  return navigator.serviceWorker.register("/sw.js", { scope: feedScope(slug) });
}
/** Only a registration whose scope is exactly this feed's: /@brighton is never used for /@brighton-news. */
export function pickFeedRegistration<T extends { scope: string }>(regs: readonly T[], slug: string): T | null {
  return regs.find((r) => { try { return new URL(r.scope).pathname === feedScope(slug); } catch { return false; } }) ?? null;
}
/** This feed's registration if it already exists; never makes one. */
export async function existingFeedRegistration(slug: string): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  return pickFeedRegistration(await navigator.serviceWorker.getRegistrations(), slug);
}
/** The old whole-site registration at "/" stopped any feed's app matching: remove it where a browser has one. */
export async function dropRootRegistration(): Promise<void> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  try {
    for (const r of await navigator.serviceWorker.getRegistrations()) {
      if (new URL(r.scope).pathname === "/") await r.unregister();
    }
  } catch { /* nothing to remove */ }
}

const active = (reg: ServiceWorkerRegistration) => new Promise<void>((resolve, reject) => {
  if (reg.active) return resolve();
  const w = reg.installing ?? reg.waiting;
  if (!w) return reject(new Error("no worker"));
  const timer = setTimeout(() => reject(new Error("worker timeout")), 10_000);
  w.addEventListener("statechange", () => { if (w.state === "activated") { clearTimeout(timer); resolve(); } });
});

let cachedKey: string | null = null;

/** The browser side of the rules, for one feed. `api` posts to save-push-subscription and returns its JSON, or null. */
export function browserEnv(topicId: string, slug: string, api: (body: Record<string, unknown>) => Promise<Record<string, unknown> | null>): PushEnv {
  const raw = new Map<string, PushSubscription>();
  const toSub = (p: PushSubscription): Sub => {
    const j = p.toJSON();
    raw.set(p.endpoint, p);
    return { endpoint: p.endpoint, auth: j.keys?.["auth"] ?? "", key: b64(p.options?.applicationServerKey ?? null), json: j };
  };
  return {
    permission: async (ask) => (ask && Notification.permission === "default" ? Notification.requestPermission() : Notification.permission),
    key: async () => {
      if (cachedKey) return cachedKey;
      const k = (await api({ action: "key" }))?.["publicKey"];
      cachedKey = typeof k === "string" ? k : null;
      return cachedKey;
    },
    getSub: async () => {
      const reg = await existingFeedRegistration(slug);
      const p = reg ? await reg.pushManager.getSubscription() : null;
      return p ? toSub(p) : null;
    },
    subscribe: async (key) => {
      const reg = await feedRegistration(slug);
      await active(reg);
      return toSub(await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) }));
    },
    unsubscribe: async (sub) => { await raw.get(sub.endpoint)?.unsubscribe(); },
    save: async (kind, sub, previous) =>
      (await api({ topicId, notificationType: kind, subscription: sub.json, ...(previous ? { previous } : {}) }))?.["success"] === true,
    status: async (proof) => {
      const r = await api({ action: "status", topicId, device: proof });
      return r ? kinds(r["types"]) : null;
    },
    off: async (kind, proof) => (await api({ action: "off", topicId, notificationType: kind, device: proof }))?.["success"] === true,
    recall: () => {
      try {
        const v = JSON.parse(localStorage.getItem(rememberKey(topicId)) ?? "null") as Partial<Remembered> | null;
        return v && typeof v.endpoint === "string" && typeof v.auth === "string" ? { endpoint: v.endpoint, auth: v.auth, types: kinds(v.types) } : null;
      } catch { return null; }
    },
    remember: (r) => {
      try { if (r) localStorage.setItem(rememberKey(topicId), JSON.stringify(r)); else localStorage.removeItem(rememberKey(topicId)); } catch { /* private mode */ }
    },
  };
}
