import { createFileRoute } from "@tanstack/react-router";
import { verifyStripeSignature } from "@/lib/stripeSignature";

// Stripe webhook. Reachable without sign-in; trusted only after the Stripe signature checks out.
// It passes just the event id on: check-subscription re-reads the event and everything it names
// from Stripe, so nothing in this request body is trusted.
export const Route = createFileRoute("/api/public/stripe-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["STRIPE_WEBHOOK_SECRET"];
        const header = request.headers.get("stripe-signature") ?? "";
        const raw = await request.text();
        if (!secret || !header || !(await verifyStripeSignature(raw, header, secret))) {
          return new Response("Invalid signature", { status: 400 });
        }
        let eventId = "";
        try { eventId = String(JSON.parse(raw)?.id ?? ""); } catch { /* handled below */ }
        if (!eventId.startsWith("evt_")) return new Response("Bad event", { status: 400 });

        const base = process.env["SUPABASE_URL"] ?? "https://fpoywkjgdapgjtdeooak.supabase.co";
        const key = process.env["SUPABASE_SERVICE_ROLE_KEY"]!;
        const res = await fetch(`${base}/functions/v1/check-subscription`, {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, apikey: key, "Content-Type": "application/json" },
          body: JSON.stringify({ action: "stripe_event", event_id: eventId }),
        });
        // A failure returns 500 so Stripe retries; grants are once per session.
        return new Response(res.ok ? "ok" : "retry", { status: res.ok ? 200 : 500 });
      },
    },
  },
});
