import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PictureStyleCard } from '@/components/settings/PictureStyleCard';
import { needsPublishIllustration } from '../../supabase/functions/_shared/illustration-gate';

const mocks = vi.hoisted(() => ({ invoke: vi.fn(), update: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  functions: { invoke: mocks.invoke },
  from: () => ({ update: (values: unknown) => { mocks.update(values); return { eq: () => Promise.resolve({ error: null }) }; } }),
} }));

vi.mock('@/hooks/usePictureReferenceSize', () => ({ usePictureReferenceSize: () => ({ data: true, isPending: false, isError: false }) }));

const saved = vi.fn();
const setup = (card: unknown = null) => render(
  <QueryClientProvider client={new QueryClient()}>
    <PictureStyleCard topicId="zztest_feed" illustrationStyle="editorial_illustrative" card={card} onSaved={saved} />
  </QueryClientProvider>,
);
const stories = [{ id: 's1', title: 'One' }, { id: 's2', title: 'Two' }, { id: 's3', title: 'Three' }];
const drawOk = (_name: string, opts: { body: Record<string, unknown> }) =>
  Promise.resolve(opts.body['styleReference'] === 'stories'
    ? { data: { stories }, error: null }
    : { data: { illustration_url: `https://x/${String(opts.body['storyId'])}.webp` }, error: null });

beforeEach(() => { vi.clearAllMocks(); });
afterEach(() => cleanup());

describe('picture style card', () => {
  it('shows the feed\'s current style as a filled card with nothing to save', () => {
    setup();
    expect(screen.getByRole('radio', { name: 'Illustrative' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByLabelText('Description')).toHaveValue('Flat screen-print shapes in two or three inks on white paper. Simple figures, no outlines, a little print grain.');
    expect(screen.queryByRole('button', { name: 'Preview' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Use this style' })).not.toBeInTheDocument();
  });

  it('an edited card must be previewed on three stories before it can be used', async () => {
    mocks.invoke.mockImplementation(drawOk);
    setup();
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Cut-paper shapes, three flat colours.' } });
    expect(screen.queryByRole('button', { name: 'Use this style' })).not.toBeInTheDocument();
    expect(screen.getByText('3 pictures, 9 credits')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Use this style' })).toBeInTheDocument());
    expect(screen.getAllByRole('img', { name: /^Preview for/ })).toHaveLength(3);
    const previews = mocks.invoke.mock.calls.filter((c) => c[1].body.previewCard);
    expect(previews).toHaveLength(3);
    expect(previews[0]![1].body.previewCard).toMatchObject({ look: 'illustrative', description: 'Cut-paper shapes, three flat colours.' });
    expect(mocks.update).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Use this style' }));
    await waitFor(() => expect(saved).toHaveBeenCalled());
    expect(mocks.update.mock.calls[0]![0]).toMatchObject({ illustration_style: 'editorial_illustrative', picture_style_card: { look: 'illustrative', description: 'Cut-paper shapes, three flat colours.' } });
  });

  it('a further edit after previewing needs a new preview', async () => {
    mocks.invoke.mockImplementation(drawOk);
    setup();
    fireEvent.click(screen.getByRole('radio', { name: 'Icon' }));
    expect(screen.getByText('3 pictures, 3 credits')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Use this style' })).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Avoid'), { target: { value: 'People' } });
    expect(screen.queryByRole('button', { name: 'Use this style' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Preview' })).toBeInTheDocument();
  });

  it('says so plainly when the previews cannot be drawn, and keeps the raw error out', async () => {
    mocks.invoke.mockImplementation((_n: string, opts: { body: Record<string, unknown> }) => Promise.resolve(opts.body['styleReference'] === 'stories'
      ? { data: { stories }, error: null } : { data: null, error: new Error('upstream 500 secret detail') }));
    setup();
    fireEvent.click(screen.getByRole('radio', { name: 'Photographic' }));
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent("Couldn't draw the previews. Try again."));
    expect(screen.queryByText(/secret detail/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Use this style' })).not.toBeInTheDocument();
  });
});

describe('source photos first (unchanged rule)', () => {
  it('a live story that already has a source photo gets no automatic picture', () => {
    expect(needsPublishIllustration({ status: 'published', is_published: true, cover_illustration_url: 'https://source.example/photo.jpg' })).toBe(false);
    expect(needsPublishIllustration({ status: 'published', is_published: true, cover_illustration_url: null })).toBe(true);
  });
});
