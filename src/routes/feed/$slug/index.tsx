import { createFileRoute } from "@tanstack/react-router";
import TopicFeed from "@/pages/TopicFeed";
import { feedShareMeta, shareHead } from "@/lib/shareMeta";
import { feedFirstScreen } from "@/lib/feedFirstScreen";
import { FeedSplash } from "@/components/feed/FeedSplash";

export const Route = createFileRoute("/feed/$slug/")({
  loader: async ({ params }) => {
    const [meta, firstScreen] = await Promise.all([feedShareMeta(params.slug), feedFirstScreen(params.slug)]);
    return { meta, firstScreen };
  },
  head: ({ loaderData }) => {
    const shared = shareHead(loaderData?.meta) as { meta?: any[]; links?: any[] };
    const h = { ...shared, meta: [...(shared.meta ?? []), { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] };
    const cover = loaderData?.firstScreen?.firstCover;
    if (!cover) return h;
    // News covers: phones (2x, up to 400px) ask for exactly this size. Event photos: one address for every screen.
    const media = loaderData?.firstScreen?.firstCoverMedia;
    return { ...h, links: [...(h.links ?? []), { rel: "preload", as: "image", href: cover, fetchpriority: "high", ...(media ? { media } : {}) }] };
  },
  component: FeedPage,
});

function FeedPage() {
  const { firstScreen } = Route.useLoaderData();
  return (
    <>
      <FeedSplash firstScreen={firstScreen} />
      <TopicFeed />
    </>
  );
}
