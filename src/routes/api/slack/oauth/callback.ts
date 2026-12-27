import { createFileRoute } from "@tanstack/react-router";
import { slackCallback } from "@/lib/slack.server";

// Where Slack sends a person back after "Add to Slack" (this exact address is registered in the Slack app).
// Reachable without sign-in, so it trusts only the one-time state it issued itself: anything else saves nothing.
// It answers with a redirect and a plain message; the posting address and the client secret never leave the server.
export const Route = createFileRoute("/api/slack/oauth/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const q = new URL(request.url).searchParams;
        let to = "/connect/slack/done?result=failed";
        try { to = await slackCallback({ state: q.get("state"), code: q.get("code"), error: q.get("error") }); } catch { /* plain failure page */ }
        return new Response(null, { status: 302, headers: { Location: to, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
      },
    },
  },
});
