import { createFileRoute } from "@tanstack/react-router";
import Pricing from "@/pages/Pricing";

export const Route = createFileRoute("/pricing")({
  head: () => ({ meta: [
    { title: 'Pricing — Curatr' },
    { name: 'description', content: 'Create and curate for free. Publish with Curatr Pro, or talk to us about channels for your agency’s customers.' },
    { property: 'og:title', content: 'Pricing — Curatr' },
    { property: 'og:description', content: 'Create and curate for free. Publish with Curatr Pro, or talk to us about channels for your agency’s customers.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary' },
  ] }),
  component: Pricing,
});
