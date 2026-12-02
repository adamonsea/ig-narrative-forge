import { createFileRoute } from "@tanstack/react-router";
import { BackToFeed } from "@/components/feed/BackToFeed";
import SwipeMode from "@/pages/SwipeMode";

export const Route = createFileRoute("/feed/$slug/play")({
  head: () => ({
    meta: [
      { title: "Swipe | Curatr" },
      { name: "description", content: "Swipe through the latest stories from this feed." },
      { property: "og:title", content: "Swipe | Curatr" },
      { property: "og:description", content: "Swipe through the latest stories from this feed." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  errorComponent: BackToFeed,
  component: SwipeMode,
});
