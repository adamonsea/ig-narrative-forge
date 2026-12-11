import { createFileRoute } from "@tanstack/react-router";
import Index from "@/pages/Index";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: "Curatr | From everywhere to everyone" },
    { name: "description", content: "Highlights from the news, events and your own stories, gathered into one feed in your voice. Every item credited and linked back to its source." },
    { property: "og:title", content: "Curatr | From everywhere to everyone" },
    { property: "og:description", content: "Highlights from the news, events and your own stories, gathered into one feed in your voice. Every item credited and linked back to its source." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: Index,
});
