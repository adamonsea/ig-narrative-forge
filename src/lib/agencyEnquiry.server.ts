import { agencyEnquiryNotification, type AgencyEnquiry } from './agencyEnquiry';

export async function saveAgencyEnquiry(data: AgencyEnquiry): Promise<{ saved: true }> {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { data: row, error } = await supabaseAdmin.from('agency_enquiries').insert({
    name: data.name, email: data.email, agency: data.agency, customers: data.customers,
    contact_preference: data.contactPreference,
    phone: data.contactPreference === 'callback' ? data.phone : null,
  }).select('id').single();
  if (error || !row) throw new Error('Your enquiry could not be saved. Please try again.');

  // Keep the existing verified Curatr sender and owner-alert destination. Save first, so a
  // notification outage never loses an enquiry or makes the visitor submit it twice.
  const key = process.env['RESEND_API_KEY'];
  if (key) {
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': `agency-enquiry-${row.id}` },
        body: JSON.stringify({
          from: 'Curatr <noreply@curatr.pro>',
          to: [process.env['OWNER_ALERT_EMAIL'] || 'adamonsea@gmail.com'],
          reply_to: data.email,
          subject: 'New Curatr agency enquiry',
          text: agencyEnquiryNotification(data),
        }),
        signal: AbortSignal.timeout(10000),
      });
      const result: unknown = await response.json();
      if (response.ok && typeof result === 'object' && result !== null && 'id' in result && typeof result.id === 'string') {
        const { error: updateError } = await supabaseAdmin.from('agency_enquiries').update({ notification_email_id: result.id }).eq('id', row.id);
        if (updateError) console.error('Agency enquiry notification reference could not be saved.');
      } else {
        console.error('Agency enquiry notification failed:', response.status);
      }
    } catch {
      console.error('Agency enquiry saved; owner notification could not complete.');
    }
  }
  return { saved: true };
}