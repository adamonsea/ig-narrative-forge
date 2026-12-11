import { createFileRoute } from "@tanstack/react-router";
import Index from "@/pages/Index";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: "Curatr | From everywhere to everyone" },
    { name: "description", content: "The highlights from everywhere, in one feed in your voice." },
    { property: "og:title", content: "Curatr | From everywhere to everyone" },
    { property: "og:description", content: "The highlights from everywhere, in one feed in your voice." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: Index,
});
