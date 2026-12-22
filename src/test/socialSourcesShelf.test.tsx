import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { SocialSourcesShelf } from '@/components/sources/SocialSourcesShelf';
const state = vi.hoisted(() => ({ failed: false, loading: false, social: { enabled: true, sources: [], items: [] }, refresh: vi.fn() }));
vi.mock('@/hooks/useTopicSocial', () => ({ useTopicSocial: () => ({ ...state, setSourceActive: vi.fn() }) }));
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock('@/lib/social.functions', () => ({ addBlueskyAccount: vi.fn(), gatherBluesky: vi.fn(), suggestBlueskyAccounts: vi.fn(), dismissBlueskySuggestion: vi.fn(), addSocialChannel: vi.fn(), dismissSocialSuggestion: vi.fn(), gatherSocial: vi.fn(), suggestSocialChannels: vi.fn() }));
afterEach(() => { cleanup(); state.failed = false; });
describe('YouTube Sources shelf', () => {
  it('keeps a failed channel lookup visible with a retry', () => {
    state.failed = true;
    render(<SocialSourcesShelf topicId="feed" />);
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load YouTube channels.");
    expect(screen.getByRole('button', { name: 'Retry' })).toBeVisible();
  });
  it('confirms the channel added through the main source sheet', () => {
    render(<SocialSourcesShelf topicId="feed" addedChannel="Eastbourne Life" />);
    expect(screen.getByRole('status')).toHaveTextContent('Added Eastbourne Life to YouTube.');
    expect(screen.getByRole('heading', { name: /^YouTube$/ })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Add a YouTube channel' })).toBeNull();
  });
});
