import { createFileRoute } from "@tanstack/react-router";
import AdminPanel from "@/pages/AdminPanel";
import { adminHead } from "@/lib/adminAreas";

export const Route = createFileRoute("/admin/growth")({
  head: () => adminHead("growth"),
  component: () => <AdminPanel area="growth" />,
});
