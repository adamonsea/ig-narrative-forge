import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
export interface SourceReadResult { outcome: 'connected' | 'partial' | 'unreadable'; url: string; method: string; count: number; events: boolean; rssUrl: string | null; tried: string[]; firecrawlUsed: boolean }
/** Retain the existing guarded ingestion service; no privileged client crosses this boundary. */
export const testSource = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ topicId: z.string().uuid(), url: z.string().url().max(2048) }).parse(v))
  .handler(async ({ data, context }): Promise<SourceReadResult> => {
    const { data: result, error } = await context.supabase.functions.invoke('validate-content-source', { body: { ...data, resilience: true } });
    if (error || !result?.success) throw new Error('The check could not finish. Try again later.');
    return result as SourceReadResult;
  });
