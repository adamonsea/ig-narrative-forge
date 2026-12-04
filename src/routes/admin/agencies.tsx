import { createFileRoute } from "@tanstack/react-router";
import AgencyAdminPage from "@/pages/AgencyAdminPage";

export const Route = createFileRoute("/admin/agencies")({
  head: () => ({ meta: [{ title: "Agencies · Curatr admin" }, { name: "robots", content: "noindex" }] }),
  component: AgencyAdminPage,
});
