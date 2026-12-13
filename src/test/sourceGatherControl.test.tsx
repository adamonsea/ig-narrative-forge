import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SourceGatherControl } from '@/components/sources/SourceGatherControl';
import { gatherView, type GatherStatus } from '@/lib/gatherState';
import type { ManualGather } from '@/hooks/useManualGather';

afterEach(cleanup);
const now = Date.parse('2026-12-13T12:00:00Z');
const base: GatherStatus = { status: null, requested_at: null, finished_at: null, stories_found: null, cooldown_until: null, last_gathered_at: null, next_auto_at: '2026-12-13T14:40:00Z', now: '' };
function model(status: GatherStatus): ManualGather {
  const view = gatherView(status, now);
  return { status, view, error: null, now, pending: false, loaded: true, canGather: view.canGather, refresh: vi.fn(), request: vi.fn() };
}
describe('individual source Gather', () => {
  it('blocks all source buttons during the shared feed cooldown', () => {
    const gather = vi.fn();
    const manual = model({ ...base, status: 'done', source_id: 'first', source_kind: 'news', cooldown_until: '2026-12-13T12:14:00Z' });
    render(<SourceGatherControl manual={manual} sourceId="other" name="Other news" lastGatheredAt="2026-12-13T11:48:00Z" onGather={gather} />);
    const button = screen.getByRole('button', { name: 'Gather from Other news now' });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(gather).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Gather information for Other news' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Gathered 12 min ago');
    expect(screen.getByRole('dialog')).toHaveTextContent('Next manual gather in 14 min');
    expect(screen.getByText(/Next automatic gather 14:40/)).toBeVisible();
  });
  it('shows gathering only for the selected source and prevents other source requests', () => {
    const manual = model({ ...base, status: 'queued', source_id: 'first', source_kind: 'news' });
    render(<><SourceGatherControl manual={manual} sourceId="first" name="First news" lastGatheredAt={null} onGather={vi.fn()} />
      <SourceGatherControl manual={manual} sourceId="events" kind="events" name="Events" lastGatheredAt={null} onGather={vi.fn()} /></>);
    expect(screen.getByRole('button', { name: 'Gathering from First news' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Gather from Events now' })).toBeDisabled();
  });
  it('allows the selected source again when the cooldown expires', () => {
    const gather = vi.fn();
    render(<SourceGatherControl manual={model({ ...base, status: 'done', cooldown_until: '2026-12-13T12:00:00Z' })} sourceId="first" name="First news" lastGatheredAt={null} onGather={gather} />);
    fireEvent.click(screen.getByRole('button', { name: 'Gather from First news now' }));
    expect(gather).toHaveBeenCalledOnce();
  });
});