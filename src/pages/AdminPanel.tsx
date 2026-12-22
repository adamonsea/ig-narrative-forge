import { Link, Navigate } from '@/lib/router-compat';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/hooks/useAuth';
import { AppLayout } from '@/components/AppLayout';
import { usePageFavicon } from '@/hooks/usePageFavicon';
import { SourceHealthMonitor } from '@/components/SourceHealthMonitor';
import { ImageGenerationMetricsPanel } from '@/components/ImageGenerationMetricsPanel';
import { AICostDashboard } from '@/components/AICostDashboard';
import { McpEntitlementsPanel } from '@/components/admin/McpEntitlementsPanel';
import { SectionLabel } from '@/components/ui/section-label';
import { VoucherCodesPanel } from '@/components/admin/VoucherCodesPanel';
import { SiteStatsPanel } from '@/components/admin/SiteStatsPanel';
import { FeedHealthPanel } from '@/components/admin/FeedHealthPanel';
import { FeedSourcesPanel } from '@/components/admin/FeedSourcesPanel';
import { SocialTrialPanel } from '@/components/admin/SocialTrialPanel';
import { ReaderConsistencyPanel } from '@/components/admin/ReaderConsistencyPanel';
import { CustomersDirectory } from '@/components/admin/CustomersDirectory';
import { AdminArchive } from '@/components/admin/AdminArchive';
import { AgencyEnquiries } from '@/components/admin/AgencyEnquiries';
import { AdminBillingPanel } from '@/components/billing/AdminBillingPanel';
import { PictureReferenceSetting } from '@/components/billing/PictureReferenceSetting';
import AgencyAdminPage from '@/pages/AgencyAdminPage';
import { ADMIN_AREAS, type AdminArea } from '@/lib/adminAreas';
import { cn } from '@/lib/utils';

/** Super admin: six areas, each at its own address (/admin/<area>). */
export default function AdminPanel({ area }: { area: AdminArea }) {
  const { user, userRole, loading, isAdmin, isProductOwner } = useAuth();
  usePageFavicon();
  const current = ADMIN_AREAS.find((a) => a.id === area) ?? ADMIN_AREAS[0];

  // The role arrives just after sign-in; wait for it so admins aren't bounced to the dashboard
  if (loading || (user && userRole === null)) {
    return (
      <div className="container mx-auto min-h-dvh space-y-6 py-8" aria-busy="true">
        <Skeleton className="h-10 w-40" />
        <Skeleton className="h-11 w-full max-w-xl" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!user) return <Navigate to="/auth?mode=signin" replace />;
  if (!isAdmin) return <Navigate to="/dashboard" replace />;

  return (
    <AppLayout>
      <div className="min-h-dvh bg-background">
        <div className="container mx-auto space-y-6 py-8">
          <h1 className="display-heading text-3xl text-foreground">Admin</h1>

          <nav aria-label="Admin areas" className="-mx-4 overflow-x-auto border-b px-4">
            <ul className="flex gap-1">
              {ADMIN_AREAS.map((a) => (
                <li key={a.id}>
                  <Link
                    to={`/admin/${a.id}`}
                    aria-current={a.id === current.id ? 'page' : undefined}
                    className={cn(
                      'flex h-11 items-center whitespace-nowrap border-b-2 px-3 text-base',
                      a.id === current.id
                        ? 'border-purple-bright font-medium text-foreground'
                        : 'border-transparent text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {a.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <header className="space-y-1">
            <h2 className="text-2xl font-semibold text-foreground">{current.label}</h2>
            <p className="text-sm text-muted-foreground">{current.line}</p>
          </header>

          <div className="space-y-8">
            {area === 'overview' && (
              <>
                <FeedHealthPanel />
                <SourceHealthMonitor />
                <FeedSourcesPanel />
                <SocialTrialPanel />
              </>
            )}

            {area === 'customers' && (
              <>
                <CustomersDirectory />
                <section>
                  <SectionLabel>Add-on access</SectionLabel>
                  <McpEntitlementsPanel />
                </section>
                <AgencyEnquiries />
              </>
            )}

            {area === 'agencies' && <AgencyAdminPage embedded />}

            {area === 'costs' && (
              <>
                <PictureReferenceSetting />
                <AdminBillingPanel />
                <section>
                  <SectionLabel>Picture cost and speed</SectionLabel>
                  <ImageGenerationMetricsPanel />
                </section>
                <AICostDashboard />
                {isProductOwner && (
                  <section>
                    <SectionLabel>Voucher codes</SectionLabel>
                    <VoucherCodesPanel />
                  </section>
                )}
              </>
            )}

            {area === 'growth' && <SiteStatsPanel />}

            {area === 'tools' && (
              <>
                <section>
                  <SectionLabel>Design</SectionLabel>
                  <Link to="/design" className="inline-flex h-11 items-center text-base underline underline-offset-4 hover:text-foreground">Design system</Link>
                </section>
                <ReaderConsistencyPanel />
                <section>
                  <SectionLabel>Archive</SectionLabel>
                  <AdminArchive />
                </section>
              </>
            )}
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
