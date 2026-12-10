import React from 'react';
import { Link } from '@/lib/router-compat';
import { Spinner } from '@/components/ui/spinner';
import { useAuth } from '@/hooks/useAuth';
import { Navigate } from '@/lib/router-compat';
import { AppLayout } from '@/components/AppLayout';
import { usePageFavicon } from '@/hooks/usePageFavicon';
import { QueueManager } from '@/components/QueueManager';
import { SourceCleanup } from '@/components/SourceCleanup';
import { SourceHealthMonitor } from '@/components/SourceHealthMonitor';
import { ImageGenerationMetricsPanel } from '@/components/ImageGenerationMetricsPanel';
import { ABTestDashboard } from '@/components/admin/ABTestDashboard';
import { WaitlistPanel } from '@/components/admin/WaitlistPanel';
import { McpEntitlementsPanel } from '@/components/admin/McpEntitlementsPanel';
import { SectionLabel } from '@/components/ui/section-label';
import { Disclosure } from '@/components/ui/editorial';
import { VoucherCodesPanel } from '@/components/admin/VoucherCodesPanel';
import { SatiricalBenchPanel } from '@/components/admin/SatiricalBenchPanel';
import { SiteStatsPanel } from '@/components/admin/SiteStatsPanel';
import { FeedHealthPanel } from '@/components/admin/FeedHealthPanel';
import { ReaderConsistencyPanel } from '@/components/admin/ReaderConsistencyPanel';
import { CustomersDirectory } from '@/components/admin/CustomersDirectory';
import { AdminArchive } from '@/components/admin/AdminArchive';
import AgencyAdminPage from '@/pages/AgencyAdminPage';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ADMIN_LEGACY } from '@/lib/featureFlags';
import { AgencyEnquiries } from '@/components/admin/AgencyEnquiries';

const TABS = ['health', 'agencies', 'customers', 'tools'] as const;
type Tab = (typeof TABS)[number];

export default function AdminPanel({ tab, onTab }: { tab?: string | undefined; onTab?: ((t: Tab) => void) | undefined } = {}) {
  const { user, userRole, loading, isAdmin, isProductOwner } = useAuth();
  usePageFavicon();
  const current: Tab = (TABS as readonly string[]).includes(tab ?? '') ? (tab as Tab) : 'health';

  // The role arrives just after sign-in; wait for it so admins aren't bounced to the dashboard
  if (loading || (user && userRole === null)) {
    return (
      <div className="min-h-dvh flex items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  if (!user) return <Navigate to="/auth?mode=signin" replace />;
  if (!isAdmin) return <Navigate to="/dashboard" replace />;

  const legacy = ADMIN_LEGACY.cartoonBench || ADMIN_LEGACY.experiments || ADMIN_LEGACY.waitlist;

  return (
    <AppLayout>
      <div className="min-h-dvh bg-background">
        <div className="container mx-auto py-8 space-y-8">
          <h1 className="display-heading text-3xl text-foreground">Admin</h1>

          <Tabs value={current} onValueChange={(v) => onTab?.(v as Tab)}>
            <TabsList>
              <TabsTrigger value="health">Overview & health</TabsTrigger>
              <TabsTrigger value="agencies">Agencies</TabsTrigger>
              <TabsTrigger value="customers">Customers & feeds</TabsTrigger>
              <TabsTrigger value="tools">Settings & tools</TabsTrigger>
            </TabsList>

            <TabsContent value="health" className="space-y-8 pt-6">
              <FeedHealthPanel />
              <SourceHealthMonitor />
              <SiteStatsPanel />
              <ReaderConsistencyPanel />
              {ADMIN_LEGACY.queueManager && <QueueManager />}
            </TabsContent>

            <TabsContent value="agencies" className="space-y-6 pt-6">
              <AgencyEnquiries />
              <AgencyAdminPage embedded />
              <section>
                <SectionLabel>AI costs</SectionLabel>
                <ImageGenerationMetricsPanel />
                <p className="pt-2 text-sm text-muted-foreground">
                  <Link to="/admin/ai-costs" className="underline underline-offset-4 hover:text-foreground">Full AI cost dashboard</Link>
                </p>
              </section>
            </TabsContent>

            <TabsContent value="customers" className="space-y-8 pt-6">
              <CustomersDirectory />
              <section>
                <SectionLabel>Add-on access</SectionLabel>
                <McpEntitlementsPanel />
              </section>
            </TabsContent>

            <TabsContent value="tools" className="space-y-8 pt-6">
              {isProductOwner && (
                <section>
                  <SectionLabel>Voucher codes</SectionLabel>
                  <VoucherCodesPanel />
                </section>
              )}
              <section>
                <SectionLabel>Design</SectionLabel>
                <div className="flex flex-wrap gap-x-6 gap-y-2 text-base">
                  <Link to="/design" className="underline underline-offset-4 hover:text-foreground">Design system</Link>
                  {ADMIN_LEGACY.designCompares && <Link to="/design/event-cards" className="underline underline-offset-4 hover:text-foreground">Event cards: A or B</Link>}
                  {ADMIN_LEGACY.designCompares && <Link to="/design/story-covers" className="underline underline-offset-4 hover:text-foreground">Story covers</Link>}
                </div>
              </section>
              <section>
                <SectionLabel>Archive</SectionLabel>
                <AdminArchive />
              </section>
              {ADMIN_LEGACY.sourceCleanup && <SourceCleanup />}
              {legacy && (
                <section className="space-y-4 border-t pt-6">
                  {ADMIN_LEGACY.cartoonBench && <Disclosure label="Satirical cartoon bench"><SatiricalBenchPanel /></Disclosure>}
                  {ADMIN_LEGACY.experiments && <Disclosure label="Experiments"><ABTestDashboard /></Disclosure>}
                  {ADMIN_LEGACY.waitlist && <Disclosure label="Waitlist"><WaitlistPanel /></Disclosure>}
                </section>
              )}
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </AppLayout>
  );
}
