import { createFileRoute } from "@tanstack/react-router";
import AgencyPage from "@/pages/AgencyPage";

export const Route = createFileRoute("/agency")({
  head: () => ({ meta: [{ title: "Agency credits · Curatr" }, { name: "robots", content: "noindex" }] }),
  component: AgencyPage,
});
