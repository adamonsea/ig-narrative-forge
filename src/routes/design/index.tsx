import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { Navigate } from "@/lib/router-compat";
import { useAuth } from "@/hooks/useAuth";

const DesignSystem = lazy(() => import("@/pages/design/DesignSystem"));

export const Route = createFileRoute("/design/")({
  head: () => ({ meta: [
    { title: 'Workspace design system | Curatr' },
    { name: 'description', content: 'Curatr workspace controls, editorial states and settings patterns.' },
    { property: 'og:title', content: 'Workspace design system | Curatr' },
    { property: 'og:description', content: 'Curatr workspace controls, editorial states and settings patterns.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary' },
    { name: 'robots', content: 'noindex' },
  ] }),
  component: DesignGate,
});

// Admin check runs before the guide's code is requested, so non-admins never download it.
function DesignGate() {
  const { user, userRole, isAdmin, loading } = useAuth();
  if (loading || (user && userRole === null)) return null;
  if (!user) return <Navigate to="/auth?mode=signin" replace />;
  if (!isAdmin) return <Navigate to="/dashboard" replace />;
  return (
    <Suspense fallback={null}>
      <DesignSystem />
    </Suspense>
  );
}
