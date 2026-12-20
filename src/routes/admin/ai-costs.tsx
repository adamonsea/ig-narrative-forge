import { createFileRoute, redirect } from "@tanstack/react-router";

// The AI cost dashboard now lives in Costs; keep the old link working.
export const Route = createFileRoute("/admin/ai-costs")({
  beforeLoad: () => { throw redirect({ to: "/admin/costs", statusCode: 301 }); },
});
