import { describe, expect, it } from "vitest";
import { verifyStripeSignature } from "@/lib/stripeSignature";

async function sign(secret: string, t: number, body: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${body}`));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

describe("Stripe webhook signature", () => {
  const body = '{"id":"evt_1"}';
  const t = 1_800_000_000;
  it("accepts a correctly signed event", async () => {
    expect(await verifyStripeSignature(body, `t=${t},v1=${await sign("whsec_a", t, body)}`, "whsec_a", t)).toBe(true);
  });
  it("refuses a wrong secret, an altered body and an old timestamp", async () => {
    const v1 = await sign("whsec_a", t, body);
    expect(await verifyStripeSignature(body, `t=${t},v1=${v1}`, "whsec_b", t)).toBe(false);
    expect(await verifyStripeSignature('{"id":"evt_2"}', `t=${t},v1=${v1}`, "whsec_a", t)).toBe(false);
    expect(await verifyStripeSignature(body, `t=${t},v1=${v1}`, "whsec_a", t + 600)).toBe(false);
    expect(await verifyStripeSignature(body, "", "whsec_a", t)).toBe(false);
  });
});
