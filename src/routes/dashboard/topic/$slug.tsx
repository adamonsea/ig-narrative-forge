import { createFileRoute } from "@tanstack/react-router";
import TopicDashboard from "@/pages/TopicDashboard";

export const Route = createFileRoute("/dashboard/topic/$slug")({
  validateSearch: (search: Record<string, unknown>): { tab?: string; section?: string; sources?: string; source?: string; sourceKind?: string } => ({
    ...(typeof search["tab"] === "string" ? { tab: search["tab"] } : {}),
    ...(typeof search["section"] === "string" ? { section: search["section"] } : {}),
    ...(typeof search["sources"] === "string" ? { sources: search["sources"] } : {}),
    ...(typeof search["source"] === "string" ? { source: search["source"] } : {}),
    ...(typeof search["sourceKind"] === "string" ? { sourceKind: search["sourceKind"] } : {}),
  }),
  head: () => ({ meta: [
    { title: "Feed Desk | Curatr" },
    { name: "description", content: "Manage stories, events and your live Curatr feed." },
    { property: "og:title", content: "Feed Desk | Curatr" },
    { property: "og:description", content: "Manage stories, events and your live Curatr feed." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: TopicDashboard,
});
