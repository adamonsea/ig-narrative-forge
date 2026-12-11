import { createFileRoute } from "@tanstack/react-router";
import Redeem from "@/pages/Redeem";

export const Route = createFileRoute("/redeem")({
  head: () => ({ meta: [{ title: 'Redeem a code — Curatr' }, { name: 'robots', content: 'noindex' }] }),
  component: Redeem,
});
