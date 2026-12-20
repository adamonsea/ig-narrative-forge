import { createFileRoute } from "@tanstack/react-router";
import AdminPanel from "@/pages/AdminPanel";
import { adminHead } from "@/lib/adminAreas";

export const Route = createFileRoute("/admin/agencies")({
  head: () => adminHead("agencies"),
  component: () => <AdminPanel area="agencies" />,
});
