import { createFileRoute, redirect } from "@tanstack/react-router";

// Retired compare page; keep the old link landing somewhere useful.
export const Route = createFileRoute("/design/story-covers")({
  beforeLoad: () => { throw redirect({ to: "/admin/tools", statusCode: 301 }); },
});
