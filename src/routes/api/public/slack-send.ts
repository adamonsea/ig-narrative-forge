import { createFileRoute } from "@tanstack/react-router";
import { runSlackQueue } from "@/lib/slack.server";
import { verifyJobSecret } from "@/lib/social.server";

// Sends queued stories to each feed's own Slack channel. The database calls this when a story is first
// published. Reachable without sign-in, so it acts only for a caller holding the vault job secret and returns counts only.
export const Route = createFileRoute("/api/public/slack-send")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!(await verifyJobSecret(request.headers.get("x-sync-secret")))) return new Response("Unauthorized", { status: 401 });
        return Response.json(await runSlackQueue(), { headers: { "Cache-Control": "no-store" } });
      },
    },
  },
});
