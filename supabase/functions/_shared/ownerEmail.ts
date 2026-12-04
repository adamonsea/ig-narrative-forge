// One place for the platform owner's alert address. Set OWNER_ALERT_EMAIL in function secrets to
// change it; the fallback keeps today's recipient so no alert is ever lost.
export const OWNER_ALERT_EMAIL: string =
  (Deno.env.get('OWNER_ALERT_EMAIL') || 'adamonsea@gmail.com').trim().toLowerCase();

// Superadmin check by role (never by email). Pass a service-role client.
// deno-lint-ignore no-explicit-any
export async function isSuperadmin(service: any, userId: string): Promise<boolean> {
  const { data } = await service.from('user_roles').select('role')
    .eq('user_id', userId).eq('role', 'superadmin').maybeSingle();
  return !!data;
}

// Delivery check: `?test_alert=1` from a system caller sends one short test email to the owner
// address through the same mail path. Returns null for every normal call.
// deno-lint-ignore no-explicit-any
export async function ownerTestAlert(req: Request, service: any, fn: string, cors: Record<string, string>): Promise<Response | null> {
  if (new URL(req.url).searchParams.get('test_alert') !== '1') return null;
  const { isSystemCaller } = await import('./auth.ts');
  const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });
  if (!(await isSystemCaller(req, service))) return json({ error: 'Unauthorized' }, 401);
  const key = Deno.env.get('RESEND_API_KEY');
  if (!key) return json({ error: 'Email not configured' }, 500);
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: 'Curatr <noreply@curatr.pro>', to: [OWNER_ALERT_EMAIL],
      subject: `Test alert: ${fn}`, text: `Delivery check for ${fn}. No action needed.` }),
  });
  const out = await res.json().catch(() => ({}));
  return json({ ok: res.ok, fn, to: OWNER_ALERT_EMAIL, id: out?.id ?? null, error: res.ok ? undefined : out });
}
