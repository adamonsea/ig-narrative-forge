import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { InlineError } from '@/components/ui/editorial';

export function AgencyEnquiries() {
  const query = useQuery({
    queryKey: ['admin-agency-enquiries'],
    queryFn: async () => {
      const { data, error } = await supabase.from('agency_enquiries').select('*').order('created_at', { ascending: false }).limit(50);
      if (error) throw error;
      return data;
    },
  });
  return <section aria-label="Agency enquiries" className="space-y-4">
    <div className="flex items-center justify-between gap-4"><h2 className="text-2xl font-semibold">Agency enquiries</h2><Button variant="outline" onClick={() => void query.refetch()} disabled={query.isFetching}>Refresh</Button></div>
    {query.isPending ? <Skeleton className="h-24 rounded-xl" /> : query.isError ? <InlineError message="Enquiries could not load." actionLabel="Retry" onAction={() => void query.refetch()} /> : !query.data?.length ? <p className="text-base text-muted-foreground">No enquiries yet.</p> : query.data.map((row) => <article key={row.id} className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="text-lg font-semibold">{row.agency}</h3><time className="text-sm text-muted-foreground" dateTime={row.created_at}>{new Date(row.created_at).toLocaleString('en-GB', { timeZone: 'Europe/London' })}</time></div>
      <p className="text-base">{row.name} · <a className="break-all underline underline-offset-4" href={`mailto:${row.email}`}>{row.email}</a></p>
      <p className="whitespace-pre-wrap break-words text-base">{row.customers}</p>
      <p className="text-sm text-muted-foreground">{row.contact_preference === 'callback' ? `Callback requested · ${row.phone}` : 'Meeting requested; booking not confirmed here'}</p>
      {!row.notification_email_id && <p className="text-sm text-muted-foreground">No email notification recorded.</p>}
    </article>)}
  </section>;
}