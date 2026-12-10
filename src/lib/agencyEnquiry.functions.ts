import { createServerFn } from '@tanstack/react-start';
import { agencyEnquirySchema } from './agencyEnquiry';

// Public enquiry endpoint: no private data is returned; the shared Start CSRF guard applies.
export const submitAgencyEnquiry = createServerFn({ method: 'POST' })
  .inputValidator((input: unknown) => agencyEnquirySchema.parse(input))
  .handler(async ({ data }) => {
    const { saveAgencyEnquiry } = await import('./agencyEnquiry.server');
    return saveAgencyEnquiry(data);
  });