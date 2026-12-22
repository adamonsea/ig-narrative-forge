import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, renderHook, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useTopicSocial } from '@/hooks/useTopicSocial';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/lib/featureFlags', () => ({ FEATURES: { socialSources: true } }));
vi.mock('@/integrations/supabase/client', async () => {
  const { createClient } = await import('@supabase/supabase-js');
  return { supabase: createClient('https://fixture.supabase.co', 'fixture-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: request as unknown as typeof fetch },
  }) };
});
afterEach(() => { cleanup(); request.mockReset(); });

it('loads the channel list and refreshes after changing a channel through the real client', async () => {
  const social = { enabled: true, sources: [{ id: 'channel', account_name: 'Sussex News' }], items: [] };
  request.mockImplementation(async (url: string) => new Response(
    JSON.stringify(url.includes('get_topic_social') ? social : true),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  ));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useTopicSocial('feed'), { wrapper });
  await waitFor(() => expect(result.current.social.sources).toHaveLength(1));
  expect(result.current.failed).toBe(false);
  expect(result.current.social.sources[0]?.account_name).toBe('Sussex News');
  await act(async () => { expect(await result.current.setSourceActive('channel', false)).toBe(true); });
  expect(request.mock.calls.some(([url]) => String(url).includes('set_social_source_active'))).toBe(true);
  expect(request.mock.calls.filter(([url]) => String(url).includes('get_topic_social')).length).toBeGreaterThan(1);
  await act(async () => { expect(await result.current.setItemStatus('short', 'approved')).toBe(true); });
  expect(request.mock.calls.some(([url]) => String(url).includes('set_social_item_status'))).toBe(true);
  client.clear();
});