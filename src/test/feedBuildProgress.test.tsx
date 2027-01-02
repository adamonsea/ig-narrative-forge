import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FeedBuildProgress } from '@/components/FeedBuildProgress';
const mocks = vi.hoisted(() => ({ invoke: vi.fn(), rpc: vi.fn(), result: { data: [], count: 3 } }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  functions: { invoke: mocks.invoke }, rpc: mocks.rpc,
  from: () => { const q: any = { select: () => q, eq: () => q, neq: () => q, in: () => q, gte: () => q, order: () => q, limit: () => Promise.resolve(mocks.result), then: (f: any) => Promise.resolve(mocks.result).then(f) }; return q; },
} }));
const open = vi.fn();
const setup = () => render(<FeedBuildProgress topicId="zztest_setup" topicName="Test feed" colour="navy" sourceIds={['zztest_source']} eventSources={[]} onOpenDesk={open} onSeeFeed={() => {}} />);
beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); mocks.rpc.mockResolvedValue({ data: null, error: null }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });
describe('setup continuation', () => {
  it('lets an owner open the Desk while gathering is still pending', async () => {
    mocks.invoke.mockImplementation(() => new Promise(() => {})); setup();
    fireEvent.click(screen.getByRole('button', { name: 'Open the Desk' }));
    expect(open).toHaveBeenCalledOnce();
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(mocks.invoke).toHaveBeenCalledWith('universal-topic-scraper', expect.anything());
  });
  it('ends the wait after 90 seconds and does not start writing after a late gather', async () => {
    let finish!: (value: unknown) => void;
    mocks.invoke.mockImplementation(() => new Promise((resolve) => { finish = resolve; })); setup();
    await act(async () => { await vi.advanceTimersByTimeAsync(90000); });
    expect(screen.getByText('Your feed is set up. Check the first arrivals on the Desk.')).toBeInTheDocument();
    await act(async () => { finish({ data: { success: true }, error: null }); await vi.advanceTimersByTimeAsync(10000); });
    expect(mocks.invoke).toHaveBeenCalledTimes(1);
  });
  it('shows a recoverable failure when the service returns an error', async () => {
    mocks.invoke.mockResolvedValue({ data: null, error: new Error('private details') }); setup();
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(screen.getByText('Gathering could not finish. Open the Desk to check and retry.')).toBeInTheDocument();
    expect(screen.queryByText('private details')).not.toBeInTheDocument();
    expect(mocks.invoke).toHaveBeenCalledTimes(1);
  });
  it('does not claim the feed is live when setup finishes with no stories', async () => {
    mocks.invoke.mockResolvedValue({ data: { success: true }, error: null }); setup();
    await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
    expect(screen.getByText('Your feed is set up')).toBeInTheDocument();
    expect(screen.queryByText('Your feed is live')).not.toBeInTheDocument();
  });
  it('says how many chosen sources have stories, and never calls a quiet one broken', async () => {
    mocks.invoke.mockResolvedValue({ data: { success: true }, error: null });
    mocks.result = { data: [{ source_id: 'zztest_a' }, { source_id: 'zztest_a' }, { source_id: 'zztest_b' }] as never, count: 3 };
    render(<FeedBuildProgress topicId="zztest_setup" topicName="Test feed" colour="navy" sourceIds={['zztest_a', 'zztest_b', 'zztest_c']} eventSources={[]} connectedNote="3 of 4 sources connected" isPrivate onOpenDesk={open} onSeeFeed={() => {}} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(screen.getByText('Stories from 2 of 3 sources so far. Quiet ones are checked again.')).toBeInTheDocument();
    expect(screen.getByText('3 of 4 sources connected')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'See the demo' })).toBeInTheDocument();
    mocks.result = { data: [], count: 3 };
  });
  it('keeps "See your feed" for a public build', async () => {
    mocks.invoke.mockResolvedValue({ data: { success: true }, error: null }); setup();
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(screen.getByRole('button', { name: 'See your feed' })).toBeInTheDocument();
    expect(screen.getByText('Stories from 0 of 1 source so far. Quiet ones are checked again.')).toBeInTheDocument();
  });
});
