import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense } from "react";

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
  component: () => (
    <Suspense fallback={null}>
      <DesignSystem />
    </Suspense>
  ),
});
