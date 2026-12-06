import { createFileRoute } from "@tanstack/react-router";
import Features from "@/pages/Features";

export const Route = createFileRoute("/features")({
  head: () => ({ meta: [
    { title: 'Curatr features | Curate news and events in your voice' },
    { name: 'description', content: 'Choose your sources, check the highlights and bring news and events together in your voice. Every story credits its original reporting.' },
    { property: 'og:title', content: 'Curatr features | Curate news and events in your voice' },
    { property: 'og:description', content: 'Choose your sources, check the highlights and bring news and events together in your voice. Every story credits its original reporting.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' },
  ] }),
  component: Features,
});
