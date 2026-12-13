import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { NewsSourcePanel } from '@/components/sources/NewsSourcePanel';
import { gatherView, type GatherStatus } from '@/lib/gatherState';
import type { ManualGather } from '@/hooks/useManualGather';
vi.mock('@/hooks/useTrustGuard', () => ({ useTrustGuard: () => () => 'local' }));
vi.mock('@/components/sources/SourceCannotRead', () => ({ SourceCannotRead: () => null }));
afterEach(cleanup);
describe('Gather inside a source panel', () => {
  it('uses the shared feed cooldown inside the real open drawer', () => {
    const now = Date.parse('2026-12-13T12:00:00Z');
    const status: GatherStatus = { status: 'done', source_id: 'test-source', source_kind: 'news', requested_at: '2026-12-13T11:54:00Z', finished_at: '2026-12-13T11:55:00Z', stories_found: 2, cooldown_until: '2026-12-13T12:14:00Z', last_gathered_at: '2026-12-13T11:55:00Z', next_auto_at: '2026-12-13T14:40:00Z', now: '' };
    const manual: ManualGather = { status, view: gatherView(status, now), error: null, now, pending: false, loaded: true, canGather: false, refresh: vi.fn(), request: vi.fn() };
    const gather = vi.fn();
    render(<TooltipProvider><NewsSourcePanel manual={manual}
      source={{ id: 'test-source', source_name: 'Test news', feed_url: 'https://example.com/news', canonical_domain: 'example.com', is_active: true, last_scraped_at: status.last_gathered_at }}
      verdict={{ health: 'healthy', reason: 'Reading normally.', label: 'Healthy' }}
      dots={[]} gap={null} lastArrivalAt={null} gathering={false} testing={false}
      onClose={vi.fn()} onGather={gather} onBackfill={vi.fn()} onArchive={vi.fn()} onRestore={vi.fn()} onRemove={vi.fn()} onSave={vi.fn()} onTest={vi.fn()}
    /></TooltipProvider>);
    const button = screen.getByRole('button', { name: 'Gather from Test news now' });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(gather).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Gather information for Test news' }));
    expect(screen.getByText(/Next manual gather in 14 min/)).toBeVisible();
  });
  it('keeps a failed result and safe refresh visible inside the open panel', () => {
    const refresh = vi.fn();
    const gather = vi.fn();
    render(<TooltipProvider><NewsSourcePanel
      source={{ id: 'test-source', source_name: 'Test news', feed_url: 'https://example.com/news', canonical_domain: 'example.com', is_active: true, last_scraped_at: null }}
      verdict={{ health: 'healthy', reason: 'Reading normally.', label: 'Healthy' }}
      dots={[]} gap={null} lastArrivalAt={null} gathering={false} testing={false}
      gatherFeedback={{ ok: false, message: "Gather couldn't confirm completion. Check the Story pool before trying again." }}
      onRefresh={refresh} onClose={vi.fn()} onGather={gather} onBackfill={vi.fn()}
      onArchive={vi.fn()} onRestore={vi.fn()} onRemove={vi.fn()} onSave={vi.fn()} onTest={vi.fn()}
    /></TooltipProvider>);
    expect(screen.getByRole('alert')).toHaveTextContent("Gather couldn't confirm completion.");
    fireEvent.click(screen.getByRole('button', { name: /^Refresh$/ }));
    expect(refresh).toHaveBeenCalledOnce();
    expect(gather).not.toHaveBeenCalled();
  });
});