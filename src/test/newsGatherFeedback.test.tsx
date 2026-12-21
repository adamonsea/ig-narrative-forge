import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { UnifiedSourceManager } from '@/components/UnifiedSourceManager';

const mock = vi.hoisted(() => ({ invoke: vi.fn(), toast: vi.fn(), changed: vi.fn(), rpc: vi.fn() }));
const source = { source_id: 'test-source', source_name: 'Test news', feed_url: 'https://example.com/news', is_active: true };
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mock.toast }) }));
vi.mock('@/hooks/useDailyContentAvailability', () => ({ useDailyContentAvailability: () => ({ availability: null, loading: false, refreshAvailability: vi.fn(), runContentMonitor: vi.fn() }) }));
vi.mock('@/components/sources/AddSourceSheet', () => ({ AddSourceSheet: () => null }));
vi.mock('@/components/sources/SocialSourcesShelf', () => ({ SocialSourcesShelf: () => null }));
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
  gather.status = null;
  mock.rpc.mockImplementation((name: string) => {
    if (name === 'get_gather_status') return Promise.resolve({ data: gather.status ?? idle(), error: null });
    if (name === 'request_manual_gather' || name === 'request_manual_source_gather') return Promise.resolve({ data: { ok: true }, error: null });
    return Promise.resolve({ data: [source], error: null });
  });
  mock.invoke.mockResolvedValue({ data: null, error: new Error('Edge Function returned a non-2xx status code') });
});
afterEach(cleanup);
const gather: { status: Record<string, unknown> | null } = { status: null };
const at = (min: number) => new Date(Date.now() + min * 60000).toISOString();
function idle() { return { status: null, requested_at: null, finished_at: null, stories_found: null, cooldown_until: null, last_gathered_at: at(-12.5), next_auto_at: at(90), now: at(0) }; }
function open() { render(<TooltipProvider><UnifiedSourceManager mode="topic" topicId="test-feed" articleCount={20} onSourcesChange={mock.changed} /></TooltipProvider>); }

describe('News Gather controls', () => {
  it('queues a manual Gather without waiting or a toast', async () => {
    mock.invoke.mockImplementation((name: string) => name === 'universal-topic-automation' ? new Promise(() => {}) : Promise.resolve({ data: null, error: null }));
    open();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Gather now' })).toBeEnabled());
    fireEvent.click(await screen.findByRole('button', { name: 'Gather now' }));
    expect(await screen.findByRole('button', { name: /Gathering/ })).toBeDisabled();
    expect(mock.rpc).toHaveBeenCalledWith('request_manual_gather', { p_topic_id: 'test-feed' });
    expect(mock.invoke).toHaveBeenCalledWith('universal-topic-automation', { body: { topicIds: ['test-feed'], manual: true } });
    expect(mock.toast).not.toHaveBeenCalled();
  });
  it('shows the cooldown timer and blocks a second manual Gather', async () => {
    gather.status = { ...idle(), status: 'done', stories_found: 3, requested_at: at(-6), finished_at: at(-5), cooldown_until: at(14) };
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Gather information' }));
    expect(await screen.findByText(/Next manual gather in 14 min/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gather now' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('3 new stories in the Story pool.');
  });
  it('queues just the selected source without waiting for ingestion', async () => {
    mock.invoke.mockImplementation(() => new Promise(() => {}));
    open();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Gather now' })).toBeEnabled());
    fireEvent.click(await screen.findByRole('button', { name: 'Gather from Test news now' }));
    await waitFor(() => expect(mock.rpc).toHaveBeenCalledWith('request_manual_source_gather', { p_topic_id: 'test-feed', p_source_id: 'test-source', p_source_kind: 'news' }));
    await waitFor(() => expect(mock.invoke).toHaveBeenCalledWith('universal-topic-automation', { body: { topicIds: ['test-feed'], manual: true } }));
    expect(mock.invoke).not.toHaveBeenCalledWith('universal-scraper', expect.anything());
    expect(mock.toast).not.toHaveBeenCalled();
  });
  it('shows a failed manual Gather inline and Refresh does not repeat ingestion', async () => {
    gather.status = { ...idle(), status: 'failed', stories_found: 0, requested_at: at(-25), finished_at: at(-2), cooldown_until: at(-5) };
    open();
    expect(await screen.findByRole('alert')).toHaveTextContent("Gather didn't finish.");
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Refresh$/ })); });
    expect(mock.invoke).not.toHaveBeenCalled();
    expect(mock.toast).not.toHaveBeenCalled();
  });
});