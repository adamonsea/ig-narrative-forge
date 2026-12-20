import { createFileRoute } from "@tanstack/react-router";
import AdminPanel from "@/pages/AdminPanel";
import { adminHead } from "@/lib/adminAreas";

export const Route = createFileRoute("/admin/tools")({
  head: () => adminHead("tools"),
  component: () => <AdminPanel area="tools" />,
});
