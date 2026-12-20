import { createFileRoute } from "@tanstack/react-router";
import AdminPanel from "@/pages/AdminPanel";
import { adminHead } from "@/lib/adminAreas";

export const Route = createFileRoute("/admin/customers")({
  head: () => adminHead("customers"),
  component: () => <AdminPanel area="customers" />,
});
