import { createFileRoute, redirect } from "@tanstack/react-router";
import { ADMIN_LEGACY } from "@/lib/featureFlags";
import { lazy, Suspense } from "react";

const StoryCoversCompare = lazy(() => import("@/pages/design/StoryCoversCompare"));

export const Route = createFileRoute("/design/story-covers")({
  // Retired compare page: hidden unless ADMIN_LEGACY.designCompares is on.
  beforeLoad: () => { if (!ADMIN_LEGACY.designCompares) throw redirect({ to: "/admin", search: { tab: "tools" } }); },
  component: () => (
    <Suspense fallback={null}>
      <StoryCoversCompare />
    </Suspense>
  ),
});
