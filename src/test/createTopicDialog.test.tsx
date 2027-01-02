import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

const m = vi.hoisted(() => ({
  auth: { user: { id: 'zztest_user' }, isAdmin: false },
  create: vi.fn(), news: vi.fn(), events: vi.fn(), suggest: vi.fn(), free: vi.fn(),
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: vi.fn().mockResolvedValue({ data: true, error: null }) } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => m.auth }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('framer-motion', () => ({
  motion: { div: ({ children, initial: _i, animate: _a, exit: _e, transition: _t, ...rest }: any) => <div {...rest}>{children}</div> },
  AnimatePresence: ({ children }: { children: ReactNode }) => <>{children}</>,
  MotionConfig: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock('@/components/feed-setup/FindingSources', () => ({ FindingSources: () => <p>Finding</p> }));
vi.mock('@/components/onboarding/WaitingAnimations', () => ({ PulsingDots: () => null }));
vi.mock('@/components/FeedBuildProgress', () => ({
  FeedBuildProgress: ({ isPrivate, onSeeFeed }: { isPrivate?: boolean; onSeeFeed: () => void }) => (
    <button onClick={onSeeFeed}>{isPrivate ? 'See the demo' : 'See your feed'}</button>
  ),
}));
vi.mock('@/lib/feedSetup/createFeed', () => ({ createFeedFromDraft: m.create }));
vi.mock('@/lib/feedSetup/prepareFeed', () => ({
  suggestFeedSetup: m.suggest, freeFeedName: m.free, findSetupNews: m.news, findSetupEvents: m.events,
}));

import { CreateTopicDialog } from '@/components/CreateTopicDialog';

const setup = {
  name: 'Jazz Daily', topic_type: 'keyword', region: null, description: 'Jazz news.', keywords: ['jazz'],
  negative_keywords: [], colour: '#2563EB', illustration_style: 'editorial_illustrative', welcome: 'Jazz.',
  brand_or_fandom: false, family_safe: false,
};
const found = (url: string, source_name: string) => ({ url, source_name, type: 'News', confidence_score: 90, rationale: 'Suggested' });
const open = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  m.auth.isAdmin = false;
  m.suggest.mockResolvedValue(setup);
  m.free.mockImplementation(async (_db: unknown, base: string) => base);
  m.news.mockResolvedValue({ list: [], picked: new Set() });
  m.events.mockResolvedValue({ list: [], picked: new Set() });
  m.create.mockResolvedValue({ feed: { id: 'zztest_feed', name: 'Jazz Daily', slug: 'jazz-daily' }, sourceIds: [], connectedNews: [], failures: 0, warnings: [] });
  vi.stubGlobal('open', open);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const show = () => render(<CreateTopicDialog open onOpenChange={() => {}} onTopicCreated={() => {}} />);
const next = () => fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
const answerAbout = () => {
  fireEvent.change(screen.getByLabelText('What your feed is about'), { target: { value: 'Jazz' } });
  next();
};
const preview = () => screen.findByRole('button', { name: 'Build it' }, { timeout: 6000 });

describe('three-question setup', () => {
  it('asks one question at a time, keeps answers on Back, and plays the answers back', async () => {
    show();
    expect(screen.getByText('1 of 3')).toBeInTheDocument();
    answerAbout();
    expect(screen.getByText('2 of 3')).toBeInTheDocument();
    const group = screen.getByRole('radiogroup', { name: 'Who is it for?' });
    expect(within(group).getAllByRole('radio').map((r) => (r as HTMLInputElement).value)).toEqual(['customers', 'team', 'community']);
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
    fireEvent.click(screen.getByRole('radio', { name: 'My team' }));
    next();
    expect(screen.getByText('3 of 3')).toBeInTheDocument();

    const box = screen.getByRole('textbox', { name: 'What do you already read?' });
    fireEvent.change(box, { target: { value: 'nope' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.getByRole('alert')).toHaveTextContent("That doesn't look like a website address");
    fireEvent.change(box, { target: { value: 'mine.org' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.getByRole('button', { name: 'Remove mine.org' })).toBeInTheDocument();
    fireEvent.change(box, { target: { value: 'www.mine.org/news' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.getByRole('alert')).toHaveTextContent('That source is already in the list');

    // Back keeps every answer
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('radio', { name: 'My team' })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByLabelText('What your feed is about')).toHaveValue('Jazz');
    next(); next();
    expect(screen.getByRole('button', { name: 'Remove mine.org' })).toBeInTheDocument();

    // Text still in the box counts; a suggestion for the same site is not listed twice
    fireEvent.change(screen.getByRole('textbox', { name: 'What do you already read?' }), { target: { value: 'pending.net' } });
    m.news.mockResolvedValue({
      list: [found('https://a.com/', 'A'), found('https://www.mine.org/feed', 'Mine again')],
      picked: new Set(['https://a.com/', 'https://www.mine.org/feed']),
    });
    next();
    await preview();

    expect(m.news.mock.calls[0]![1].description).toBe('Jazz news. For an internal team.');
    expect(screen.getByText('3 sources. One feed for your team.')).toBeInTheDocument();
    expect(screen.queryByText("Here's your feed")).not.toBeInTheDocument();
    expect(screen.queryByText('Mine again')).not.toBeInTheDocument();
    expect(screen.getAllByText('· Added by you')).toHaveLength(2);

    // The line follows the real count as sources are toggled
    fireEvent.click(screen.getByRole('button', { name: 'A' }));
    expect(screen.getByText('2 sources. One feed for your team.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Build it' }));
    await screen.findByRole('button', { name: 'See your feed' });
    const [, draft, options] = m.create.mock.calls[0]!;
    expect(draft.audience).toBe('team');
    expect(options.isPublic).toBe(true);
    expect(options.news.map((s: { url: string }) => s.url)).toEqual(['https://mine.org/', 'https://pending.net/']);
    fireEvent.click(screen.getByRole('button', { name: 'See your feed' }));
    expect(open).toHaveBeenCalledWith('/@jazz-daily', '_blank');
  }, 15000);

  it('skipping both questions builds exactly as before, and a non-admin never sees Private demo', async () => {
    show();
    answerAbout();
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    await preview();
    expect(screen.getByText('No sources yet.')).toBeInTheDocument();
    expect(screen.queryByRole('switch', { name: 'Private demo' })).not.toBeInTheDocument();
    expect(m.news.mock.calls[0]![1].description).toBe('Jazz news.');
    fireEvent.click(screen.getByRole('button', { name: 'Build it' }));
    await screen.findByRole('button', { name: 'See your feed' });
    const [, draft, options] = m.create.mock.calls[0]!;
    expect('audience' in draft).toBe(false);
    expect(options.isPublic).toBe(true);
  }, 15000);

  it('an admin can build a private demo, off by default, and it opens the demo page', async () => {
    m.auth.isAdmin = true;
    show();
    answerAbout();
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    await preview();
    const demo = screen.getByRole('switch', { name: 'Private demo' });
    expect(demo).not.toBeChecked();
    fireEvent.click(demo);
    fireEvent.click(screen.getByRole('button', { name: 'Build it' }));
    fireEvent.click(await screen.findByRole('button', { name: 'See the demo' }));
    expect(m.create.mock.calls[0]![2].isPublic).toBe(false);
    expect(open).toHaveBeenCalledWith('/studio/preview/jazz-daily', '_blank');
  }, 15000);

  it('an admin who leaves the switch off builds a public feed', async () => {
    m.auth.isAdmin = true;
    show();
    answerAbout();
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    await preview();
    fireEvent.click(screen.getByRole('button', { name: 'Build it' }));
    await screen.findByRole('button', { name: 'See your feed' });
    expect(m.create.mock.calls[0]![2].isPublic).toBe(true);
  }, 15000);
});
