import { createFileRoute, redirect } from "@tanstack/react-router";
import { ADMIN_LEGACY } from "@/lib/featureFlags";
import { lazy, Suspense } from "react";

const EventCardsCompare = lazy(() => import("@/pages/design/EventCardsCompare"));

export const Route = createFileRoute("/design/event-cards")({
  // Retired compare page: hidden unless ADMIN_LEGACY.designCompares is on.
  beforeLoad: () => { if (!ADMIN_LEGACY.designCompares) throw redirect({ to: "/admin", search: { tab: "tools" } }); },
  component: () => (
    <Suspense fallback={null}>
      <EventCardsCompare />
    </Suspense>
  ),
});
