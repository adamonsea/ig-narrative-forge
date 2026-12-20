import { createFileRoute, redirect } from "@tanstack/react-router";
import { adminAreaForTab } from "@/lib/adminAreas";

// /admin and old /admin?tab= links open the matching area.
export const Route = createFileRoute("/admin/")({
  validateSearch: (search: Record<string, unknown>): { tab?: string } =>
    typeof search["tab"] === "string" ? { tab: search["tab"] } : {},
  beforeLoad: ({ search }) => { throw redirect({ to: `/admin/${adminAreaForTab(search.tab)}` }); },
});
