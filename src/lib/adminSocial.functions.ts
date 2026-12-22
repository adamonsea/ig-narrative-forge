import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
export const getSocialTrials = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { requireTrialAdmin, readTrials } = await import('./adminSocial.server');
  await requireTrialAdmin(context.supabase, context.userId);
  return readTrials();
});
export const setSocialTrial = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ topicId: z.string().uuid(), enabled: z.boolean() }).parse(v))
  .handler(async ({ context, data }) => {
    const { requireTrialAdmin, saveTrial } = await import('./adminSocial.server');
    await requireTrialAdmin(context.supabase, context.userId, true);
    return saveTrial(data.topicId, data.enabled);
  });
