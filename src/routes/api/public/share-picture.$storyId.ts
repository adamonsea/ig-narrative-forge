import { createFileRoute } from "@tanstack/react-router";
import { ensureShareCopy } from "@/lib/sharePicture";

// The JPG copy of a published story's picture, for link previews of stories that have no copy yet: it is
// made once, stored, and the caller is sent to it. Reachable without sign-in, so it only ever acts on a
// published story's existing picture and returns nothing but a redirect to a public picture.
export const Route = createFileRoute("/api/public/share-picture/$storyId")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.storyId)) return new Response("Not found", { status: 404 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: story } = await supabaseAdmin.from("stories")
          .select("id, cover_illustration_url, cover_share_url, cover_share_width, cover_share_height, cover_share_bytes")
          .eq("id", params.storyId).eq("is_published", true).maybeSingle();
        if (!story?.cover_illustration_url) return new Response("Not found", { status: 404 });
        const copy = await ensureShareCopy(supabaseAdmin, process.env["SUPABASE_URL"] ?? "", story as never).catch(() => null);
        return new Response(null, {
          status: 302,
          headers: { Location: copy?.cover_share_url ?? story.cover_illustration_url, "Cache-Control": copy ? "public, max-age=3600" : "no-store" },
        });
      },
    },
  },
});
