import { afterEach, describe, expect, it, vi } from 'vitest';
import { saveAgencyEnquiry } from '../lib/agencyEnquiry.server';

const db = vi.hoisted(() => ({ from: vi.fn(), insert: vi.fn(), select: vi.fn(), single: vi.fn(), update: vi.fn(), eq: vi.fn() }));
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: db }));

const enquiry = { name: 'Example', email: 'example@example.com', agency: 'Example agency', customers: 'Independent publishers.', contactPreference: 'meeting' as const, phone: '', website: '' as const };

function ready() {
  db.from.mockReturnValue(db);
  db.insert.mockReturnValue(db);
  db.select.mockReturnValue(db);
  db.single.mockResolvedValue({ data: { id: 'test-enquiry-id' }, error: null });
  db.update.mockReturnValue(db);
  db.eq.mockResolvedValue({ error: null });
  vi.stubEnv('RESEND_API_KEY', 'test-only-key');
}

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.clearAllMocks(); });

describe('agency enquiry persistence', () => {
  it('saves before sending and records the notification reference', async () => {
    ready();
    vi.stubEnv('OWNER_ALERT_EMAIL', 'unrelated-alerts@example.com');
    const send = vi.fn(async (_input: RequestInfo | URL, _options?: RequestInit) => {
      expect(db.single).toHaveBeenCalledOnce();
      return new Response(JSON.stringify({ id: 'notification-id' }), { status: 200 });
    });
    vi.stubGlobal('fetch', send);
    await expect(saveAgencyEnquiry(enquiry)).resolves.toEqual({ saved: true });
    expect(db.insert).toHaveBeenCalledWith(expect.objectContaining({ contact_preference: 'meeting', phone: null }));
    expect(db.update).toHaveBeenCalledWith({ notification_email_id: 'notification-id' });
    expect(db.eq).toHaveBeenCalledWith('id', 'test-enquiry-id');
    const options = send.mock.calls[0]?.[1] as RequestInit | undefined;
    expect(options?.headers).toEqual(expect.objectContaining({ 'Idempotency-Key': 'agency-enquiry-test-enquiry-id' }));
    expect(JSON.parse(String(options?.body))).toEqual(expect.objectContaining({ to: ['adam@fromcuratr.com'], reply_to: enquiry.email }));
  });
  it('does not send an email when saving fails', async () => {
    ready();
    db.single.mockResolvedValue({ data: null, error: { message: 'Save failed' } });
    const send = vi.fn(); vi.stubGlobal('fetch', send);
    await expect(saveAgencyEnquiry(enquiry)).rejects.toThrow('could not be saved');
    expect(send).not.toHaveBeenCalled();
  });
  it('keeps a saved enquiry when email delivery fails', async () => {
    ready();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Provider unavailable')));
    await expect(saveAgencyEnquiry(enquiry)).resolves.toEqual({ saved: true });
    expect(db.insert).toHaveBeenCalledOnce();
    expect(db.update).not.toHaveBeenCalled();
  });
});