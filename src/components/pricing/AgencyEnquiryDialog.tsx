import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Link } from '@/lib/router-compat';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { AGENCY_MEETING_URL, agencyEnquirySchema, type AgencyEnquiry } from '@/lib/agencyEnquiry';
import { submitAgencyEnquiry } from '@/lib/agencyEnquiry.functions';

const empty: AgencyEnquiry = { name: '', email: '', agency: '', customers: '', contactPreference: 'callback', phone: '', website: '' };
const control = 'h-12 rounded-xl border-white/10 bg-white/[0.04] px-4 text-base text-white md:text-base placeholder:text-white/35 focus-visible:border-shop-mint focus-visible:ring-0';
const label = 'text-sm text-white/70';
const choice = (on: boolean) => `flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-full px-4 text-base transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-shop-mint ${on ? 'bg-white text-shop-ink' : 'text-white/75 hover:text-white'}`;

export function AgencyEnquiryDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [values, setValues] = useState<AgencyEnquiry>(empty);
  const [errors, setErrors] = useState<Partial<Record<keyof AgencyEnquiry, string>>>({});
  const [saved, setSaved] = useState(false);
  const submit = useServerFn(submitAgencyEnquiry);
  const mutation = useMutation({
    mutationFn: (data: AgencyEnquiry) => submit({ data }),
    onSuccess: (_result, data) => {
      setSaved(true);
      if (data.contactPreference === 'meeting') window.location.assign(AGENCY_MEETING_URL);
    },
  });
  const change = (key: keyof AgencyEnquiry, value: string) => {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
    mutation.reset();
  };
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (mutation.isPending) return;
    const result = agencyEnquirySchema.safeParse(values);
    if (!result.success) {
      const next: Partial<Record<keyof AgencyEnquiry, string>> = {};
      for (const issue of result.error.issues) {
        const key = issue.path[0] as keyof AgencyEnquiry;
        next[key] ??= issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    mutation.mutate(result.data);
  };
  const error = (key: keyof AgencyEnquiry) => errors[key] ? <p id={`agency-${key}-error`} className="text-sm text-white" role="alert">{errors[key]}</p> : null;
  const invalid = (key: keyof AgencyEnquiry) => ({ 'aria-invalid': !!errors[key], 'aria-describedby': errors[key] ? `agency-${key}-error` : undefined });

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-h-[calc(100dvh-2rem)] gap-8 overflow-y-auto rounded-3xl border-white/10 bg-shop-ink p-8 text-white sm:max-w-xl sm:p-12">
      <DialogHeader className="space-y-3 text-left">
        <DialogTitle className="font-display text-4xl font-normal">Talk to us</DialogTitle>
        <DialogDescription className="text-base text-white/65">Tell us about your agency and who you work with.</DialogDescription>
      </DialogHeader>
      {saved ? <div className="space-y-6" role="status">
        <p>Your enquiry is saved.</p>
        {values.contactPreference === 'meeting' ? <>
          <p className="text-white/75">Opening the calendar. You can also choose a time below.</p>
          <Button asChild className="w-full rounded-full bg-shop-mint text-shop-ink hover:bg-shop-mint-hover"><a href={AGENCY_MEETING_URL}>Choose a time</a></Button>
        </> : <p className="text-white/75">You’ve asked us to call you.</p>}
        <Button variant="outline" className="w-full rounded-full border-white/20 bg-transparent text-white hover:bg-white/10" onClick={() => onOpenChange(false)}>Close</Button>
      </div> : <form onSubmit={send} noValidate className="space-y-8">
        <fieldset disabled={mutation.isPending} className="space-y-6">
          <div className="grid gap-6 sm:grid-cols-2">
            <div className="space-y-2"><label className={label} htmlFor="agency-name">Your name</label><Input id="agency-name" autoComplete="name" maxLength={100} value={values.name} onChange={(e) => change('name', e.target.value)} className={control} {...invalid('name')} />{error('name')}</div>
            <div className="space-y-2"><label className={label} htmlFor="agency-email">Email</label><Input id="agency-email" type="email" autoComplete="email" maxLength={255} value={values.email} onChange={(e) => change('email', e.target.value)} className={control} {...invalid('email')} />{error('email')}</div>
          </div>
          <div className="space-y-2"><label className={label} htmlFor="agency-agency">Agency name</label><Input id="agency-agency" autoComplete="organization" maxLength={160} value={values.agency} onChange={(e) => change('agency', e.target.value)} className={control} {...invalid('agency')} />{error('agency')}</div>
          <div className="space-y-2"><label className={label} htmlFor="agency-customers">Your agency and customers</label><Textarea id="agency-customers" rows={4} maxLength={2000} value={values.customers} onChange={(e) => change('customers', e.target.value)} className={`${control} h-auto min-h-28 py-3`} {...invalid('customers')} />{error('customers')}</div>
          <fieldset className="space-y-2">
            <legend className={`${label} mb-2`}>How shall we talk?</legend>
            <div className="flex rounded-full border border-white/10 p-1">
              <label className={choice(values.contactPreference === 'callback')}><input type="radio" name="agency-contact" value="callback" checked={values.contactPreference === 'callback'} onChange={() => change('contactPreference', 'callback')} className="sr-only" />Callback</label>
              <label className={choice(values.contactPreference === 'meeting')}><input type="radio" name="agency-contact" value="meeting" checked={values.contactPreference === 'meeting'} onChange={() => change('contactPreference', 'meeting')} className="sr-only" />Meeting</label>
            </div>
          </fieldset>
          {values.contactPreference === 'callback' && <div className="space-y-2"><label className={label} htmlFor="agency-phone">Phone</label><Input id="agency-phone" type="tel" autoComplete="tel" maxLength={40} value={values.phone} onChange={(e) => change('phone', e.target.value)} className={control} {...invalid('phone')} />{error('phone')}</div>}
          <div hidden aria-hidden="true"><label htmlFor="agency-website">Leave empty</label><input id="agency-website" tabIndex={-1} autoComplete="off" maxLength={200} value={values.website} onChange={(e) => change('website', e.target.value)} /></div>
        </fieldset>
        {mutation.isError && <p role="alert" className="rounded-lg border border-white/20 p-3 text-base">Your enquiry could not be saved. Please try again.</p>}
        <p className="text-sm text-white/50">We’ll use these details to respond to your enquiry. <Link to="/privacy" className="underline underline-offset-4">Privacy</Link></p>
        <Button disabled={mutation.isPending} type="submit" className="h-12 w-full rounded-full text-base bg-shop-mint text-shop-ink hover:bg-shop-mint-hover">{mutation.isPending ? 'Sending…' : values.contactPreference === 'meeting' ? 'Send and choose a time' : 'Request a callback'}</Button>
      </form>}
    </DialogContent>
  </Dialog>;
}