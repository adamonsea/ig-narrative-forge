import { createMiddleware } from '@tanstack/react-start';
/** Existing user-managed Supabase session, attached only to same-origin server functions. */
export const sourceBearer = createMiddleware({ type: 'function' }).client(async ({ next }) => {
  const { supabase } = await import('@/integrations/supabase/client');
  const { data } = await supabase.auth.getSession();
  return next({ headers: data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {} });
});
