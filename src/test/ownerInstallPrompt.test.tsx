import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OwnerInstallPrompt } from '@/components/OwnerInstallPrompt';
import { bootstrapInstallPrompt, type NativeInstallEvent } from '@/lib/installPrompt';

const mocks = vi.hoisted(() => ({ user: { id: 'owner' } as { id: string } | null }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: mocks.user, loading: false }) }));

function offer() {
  const event = new Event('beforeinstallprompt', { cancelable: true }) as NativeInstallEvent;
  event.prompt = vi.fn(async () => {});
  event.userChoice = Promise.resolve({ outcome: 'accepted' });
  act(() => { window.dispatchEvent(event); });
  return event;
}

beforeEach(() => {
  cleanup();
  mocks.user = { id: 'owner' };
  localStorage.clear();
  document.head.querySelectorAll('link[rel="manifest"]').forEach(link => link.remove());
  const manifest = document.createElement('link');
  manifest.rel = 'manifest';
  manifest.href = '/manifest.json';
  document.head.append(manifest);
  bootstrapInstallPrompt();
  if (window.__curatrInstall) Object.assign(window.__curatrInstall, {
    event: null, eventManifest: null, installed: false, prompting: false,
    installingSlug: null, installingTopicId: null, installs: [],
  });
});
afterEach(cleanup);

describe('owner app install line', () => {
  it('appears only when the browser offers the Curatr app', () => {
    render(<OwnerInstallPrompt />);
    expect(screen.queryByRole('button', { name: 'Add Curatr to your home screen' })).toBeNull();
    offer();
    expect(screen.getByRole('button', { name: 'Add Curatr to your home screen' })).toBeTruthy();
  });

  it('uses the offered prompt', async () => {
    render(<OwnerInstallPrompt />);
    const event = offer();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Add Curatr to your home screen' })); });
    expect(event.prompt).toHaveBeenCalledTimes(1);
  });

  it('stays dismissed on the device', () => {
    const page = render(<OwnerInstallPrompt />);
    offer();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('button', { name: 'Add Curatr to your home screen' })).toBeNull();
    page.unmount();
    offer();
    render(<OwnerInstallPrompt />);
    expect(screen.queryByRole('button', { name: 'Add Curatr to your home screen' })).toBeNull();
  });

  it('never shows to signed-out readers', () => {
    mocks.user = null;
    offer();
    render(<OwnerInstallPrompt />);
    expect(screen.queryByRole('button', { name: 'Add Curatr to your home screen' })).toBeNull();
  });

  it('never offers a feed app as Curatr', () => {
    document.head.querySelector('link[rel="manifest"]')?.setAttribute('href', '/@eastbourne/manifest.webmanifest');
    render(<OwnerInstallPrompt />);
    offer();
    expect(screen.queryByRole('button', { name: 'Add Curatr to your home screen' })).toBeNull();
  });
});
