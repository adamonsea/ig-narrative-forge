import { z } from 'zod';

export const AGENCY_MEETING_URL = 'https://cal.com/adam-mcnaught-davis-h0nuxq/30min';

export const agencyEnquirySchema = z.object({
  name: z.string().trim().min(1, 'Enter your name.').max(100, 'Use up to 100 characters.'),
  email: z.string().trim().email('Enter a valid email.').max(255),
  agency: z.string().trim().min(1, 'Enter your agency name.').max(160),
  customers: z.string().trim().min(1, 'Tell us about your agency and customers.').max(2000, 'Use up to 2,000 characters.'),
  contactPreference: z.enum(['callback', 'meeting']),
  phone: z.string().trim().max(40).default(''),
  website: z.literal('').default(''),
}).strict().superRefine((data, ctx) => {
  if (data.contactPreference === 'callback' && (!/^[+\d\s().-]+$/.test(data.phone) || data.phone.replace(/\D/g, '').length < 7)) {
    ctx.addIssue({ code: 'custom', path: ['phone'], message: 'Enter a phone number for your callback.' });
  }
});

export type AgencyEnquiry = z.infer<typeof agencyEnquirySchema>;

export function agencyEnquiryNotification(data: AgencyEnquiry): string {
  return [
    'New agency enquiry',
    `Name: ${data.name}`,
    `Email: ${data.email}`,
    `Agency: ${data.agency}`,
    `Contact: ${data.contactPreference === 'callback' ? 'Callback requested' : 'Meeting booking requested (not yet confirmed)'}`,
    ...(data.contactPreference === 'callback' ? [`Phone: ${data.phone}`] : []),
    '', data.customers,
    '', 'View enquiries: https://curatr.pro/admin?tab=agencies',
  ].join('\n');
}