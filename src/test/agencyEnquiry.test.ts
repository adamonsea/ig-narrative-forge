import { describe, expect, it } from 'vitest';
import { agencyEnquirySchema, agencyEnquiryNotification } from '../lib/agencyEnquiry';

const meeting = { name: 'Alex', email: 'alex@example.com', agency: 'Example agency', customers: 'Local venues and independent publishers.', contactPreference: 'meeting' as const, phone: '', website: '' as const };

describe('agency enquiry validation', () => {
  it('accepts a meeting enquiry without a phone number', () => {
    expect(agencyEnquirySchema.safeParse(meeting).success).toBe(true);
  });
  it('requires a phone number for a callback', () => {
    expect(agencyEnquirySchema.safeParse({ ...meeting, contactPreference: 'callback' }).success).toBe(false);
    expect(agencyEnquirySchema.safeParse({ ...meeting, contactPreference: 'callback', phone: '+44 (0)1323 123456' }).success).toBe(true);
  });
  it('requires agency and customer information', () => {
    expect(agencyEnquirySchema.safeParse({ ...meeting, agency: ' ' }).success).toBe(false);
    expect(agencyEnquirySchema.safeParse({ ...meeting, customers: ' ' }).success).toBe(false);
  });
  it('rejects invalid emails, header injection and oversized text', () => {
    expect(agencyEnquirySchema.safeParse({ ...meeting, email: 'not-an-email' }).success).toBe(false);
    expect(agencyEnquirySchema.safeParse({ ...meeting, email: 'alex@example.com\r\nBcc: other@example.com' }).success).toBe(false);
    expect(agencyEnquirySchema.safeParse({ ...meeting, customers: 'a'.repeat(2001) }).success).toBe(false);
  });
  it('rejects the spam trap and unknown fields', () => {
    expect(agencyEnquirySchema.safeParse({ ...meeting, website: 'spam' }).success).toBe(false);
    expect(agencyEnquirySchema.safeParse({ ...meeting, notification_email_id: 'forged' }).success).toBe(false);
  });
  it('does not claim a calendar booking has been confirmed', () => {
    expect(agencyEnquiryNotification(meeting)).toContain('not yet confirmed');
  });
});