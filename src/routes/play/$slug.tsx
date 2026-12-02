import { createFileRoute, redirect } from "@tanstack/react-router";

// Old address: Play now lives under the feed (/@slug/play) so home-screen apps keep it in-app.
export const Route = createFileRoute("/play/$slug")({
  beforeLoad: ({ params }) => {
    throw redirect({ href: `/@${params.slug}/play`, statusCode: 301 });
  },
});
