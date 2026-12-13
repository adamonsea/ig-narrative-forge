import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { NewsSourcePanel } from '@/components/sources/NewsSourcePanel';
vi.mock('@/hooks/useTrustGuard', () => ({ useTrustGuard: () => () => 'local' }));
vi.mock('@/components/sources/SourceCannotRead', () => ({ SourceCannotRead: () => null }));
afterEach(cleanup);
describe('Gather inside a source panel', () => {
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