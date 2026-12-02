import { createFileRoute } from "@tanstack/react-router";
import { BackToFeed } from "@/components/feed/BackToFeed";
import ExplorePile from "@/pages/ExplorePile";

export const Route = createFileRoute("/feed/$slug/sift")({
  validateSearch: (search: Record<string, unknown>): { week?: string } =>
    typeof search["week"] === "string" ? { week: search["week"] } : {},
  head: () => ({
    meta: [
      { title: "Sift | Curatr" },
      { name: "description", content: "Browse this feed's stories as a pile of pictures." },
      { property: "og:title", content: "Sift | Curatr" },
      { property: "og:description", content: "Browse this feed's stories as a pile of pictures." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  errorComponent: BackToFeed,
  component: ExplorePile,
});
