import { createFileRoute, redirect } from "@tanstack/react-router";

// Old address: Sift now lives under the feed (/@slug/sift) so home-screen apps keep it in-app.
export const Route = createFileRoute("/explore/$slug")({
  beforeLoad: ({ params, location }) => {
    throw redirect({ href: `/@${params.slug}/sift${location.searchStr ?? ""}`, statusCode: 301 });
  },
});
