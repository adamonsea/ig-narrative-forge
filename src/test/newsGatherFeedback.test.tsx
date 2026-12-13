import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { UnifiedSourceManager } from '@/components/UnifiedSourceManager';

const mock = vi.hoisted(() => ({ invoke: vi.fn(), toast: vi.fn(), changed: vi.fn(), rpc: vi.fn() }));
const source = { source_id: 'test-source', source_name: 'Test news', feed_url: 'https://example.com/news', is_active: true };
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mock.toast }) }));
vi.mock('@/hooks/useDailyContentAvailability', () => ({ useDailyContentAvailability: () => ({ availability: null, loading: false, refreshAvailability: vi.fn(), runContentMonitor: vi.fn() }) }));
vi.mock('@/components/sources/AddSourceSheet', () => ({ AddSourceSheet: () => null }));
vi.mock('@/components/sources/SourcePanelParts', () => ({ BackfillFold: () => null }));
vi.mock('@/components/sources/SourceShelves', () => ({ SourceShelves: (p: { sources: { id: string; source_name: string }[]; onGather: (s: unknown) => void }) => <div>{p.sources.map(s => <button key={s.id} onClick={() => p.onGather(s)}>Gather from {s.source_name} now</button>)}</div> }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  rpc: mock.rpc,
  functions: { invoke: mock.invoke },
  from: (table: string) => {
    const reply = table === 'topics' ? { data: { id: 'test-feed', name: 'Test feed', topic_type: 'regional', is_active: true }, error: null } : { data: [], error: null };
    const query: Record<string, unknown> = {};
    for (const key of ['select', 'eq', 'in', 'gte', 'order', 'limit']) query[key] = () => query;
    query['single'] = () => Promise.resolve(reply);
    query['then'] = (resolve: (value: unknown) => void) => Promise.resolve(reply).then(resolve);
    return query;
  },
} }));

beforeEach(() => {
  vi.clearAllMocks();
  mock.rpc.mockResolvedValue({ data: [source], error: null });
  mock.invoke.mockResolvedValue({ data: null, error: new Error('Edge Function returned a non-2xx status code') });
});
afterEach(cleanup);
function open() { render(<TooltipProvider><UnifiedSourceManager mode="topic" topicId="test-feed" articleCount={20} onSourcesChange={mock.changed} /></TooltipProvider>); }

describe('News Gather controls', () => {
  it('shows failed Gather all inline and Refresh does not repeat ingestion', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Gather all now' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("Gather couldn't confirm completion.");
    expect(mock.toast).not.toHaveBeenCalled();
    expect(mock.invoke).toHaveBeenCalledWith('universal-topic-automation', { body: { topicIds: ['test-feed'], force: true, dryRun: false, maxAgeDays: 7 } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Refresh$/ })); });
    expect(mock.invoke).toHaveBeenCalledTimes(1);
    expect(mock.changed).toHaveBeenCalledTimes(2);
  });
  it('reports a failed single source by name without a red toast', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Gather from Test news now' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("Test news: Gather couldn't confirm completion.");
    expect(mock.toast).not.toHaveBeenCalled();
  });
  it('does not report success when automation returns a failed topic', async () => {
    mock.invoke.mockResolvedValue({ data: { success: true, results: [{ success: false }] }, error: null });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Gather all now' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("Gather didn't finish for every source.");
    await waitFor(() => expect(screen.getByRole('button', { name: 'Gather all now' })).toBeEnabled());
    expect(mock.toast).not.toHaveBeenCalled();
  });
});