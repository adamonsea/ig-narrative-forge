/**
 * Which Stripe customer belongs to a signed-in account.
 *
 * An email address alone never proves ownership: sign-up does not confirm it, so anyone
 * could register with another person's address. A customer found by email only counts when
 * Stripe itself records this account's ID on the customer, on one of its subscriptions, or
 * on a completed checkout. Plain TypeScript with no imports, so the rule is testable.
 */
type WithMeta = { metadata?: { user_id?: string; supabase_user_id?: string } | null };
type Session = WithMeta & { status?: string | null };

const names = (m: WithMeta, userId: string) =>
  m.metadata?.user_id === userId || m.metadata?.supabase_user_id === userId;

/** True when Stripe records this account on the customer, a subscription or a completed checkout. */
export function customerBelongsTo(
  userId: string,
  customer: WithMeta,
  subscriptions: WithMeta[] = [],
  sessions: Session[] = [],
): boolean {
  if (!userId) return false;
  if (names(customer, userId)) return true;
  if (subscriptions.some((s) => names(s, userId))) return true;
  return sessions.some((s) => s.status === 'complete' && names(s, userId));
}

/** A subscription counts for an account unless Stripe records a different account on it. */
export function subscriptionIsFor(userId: string, sub: WithMeta): boolean {
  const owner = sub.metadata?.user_id;
  return !owner || owner === userId;
}

/** The account's customer among those sharing its email, or undefined when none is proven. */
export async function ownedCustomerByEmail(
  stripe: any,
  user: { id: string; email?: string | null },
): Promise<string | undefined> {
  if (!user.email) return undefined;
  const found = await stripe.customers.list({ email: user.email, limit: 10 });
  for (const customer of found.data) {
    if (customerBelongsTo(user.id, customer)) return customer.id;
    const subs = await stripe.subscriptions.list({ customer: customer.id, status: 'all', limit: 10 });
    if (customerBelongsTo(user.id, customer, subs.data)) return customer.id;
    const sessions = await stripe.checkout.sessions.list({ customer: customer.id, limit: 20 });
    if (customerBelongsTo(user.id, customer, [], sessions.data)) return customer.id;
  }
  return undefined;
}
