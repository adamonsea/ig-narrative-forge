import { createFileRoute, redirect } from "@tanstack/react-router";

// Agencies now live in the Agencies tab of /admin; keep the old link working.
export const Route = createFileRoute("/admin/agencies")({
  beforeLoad: () => { throw redirect({ to: "/admin", search: { tab: "agencies" }, statusCode: 301 }); },
});
