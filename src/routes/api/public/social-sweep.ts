import { createFileRoute } from "@tanstack/react-router";
import { checkPosts, sweepAccounts } from "@/lib/bluesky.server";
import { fixtureRun, sweep, verifyJobSecret } from "@/lib/social.server";

// Scheduled read of followed social accounts (YouTube Shorts, Bluesky posts) and the hourly Bluesky deletion check. Reachable without sign-in, so it acts only
// for a caller holding the vault job secret (the same one every scheduled job uses) and returns counts only.
export const Route = createFileRoute("/api/public/social-sweep")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!(await verifyJobSecret(request.headers.get("x-sync-secret")))) return new Response("Unauthorized", { status: 401 });
        const body = (await request.json().catch(() => ({}))) as { action?: string; topicId?: string; input?: string | null; fixture?: Record<string, unknown> };
        const result = body.action === "fixture" && body.topicId && body.fixture
          ? await fixtureRun(body.topicId, body.input ?? null, body.fixture)
          // The hourly deletion check for Bluesky posts runs on its own, apart from gathering.
          : body.action === "check" ? { check: await checkPosts() }
          : { bluesky: await sweepAccounts(), ...(await sweep()) };
        return Response.json(result, { headers: { "Cache-Control": "no-store" } });
      },
    },
  },
});
