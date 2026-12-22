import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { requireTrialAdmin } from '@/lib/adminSocial.server';
const mocks = vi.hoisted(() => ({ admin: true, read: vi.fn(), write: vi.fn() }));
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock('@/lib/adminSocial.functions', () => ({ getSocialTrials: mocks.read, setSocialTrial: mocks.write }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ isSuperAdmin: mocks.admin }) }));
import { SocialTrialPanel } from '@/components/admin/SocialTrialPanel';
const feed = { id: 'f', name: 'Test feed', owner: 'owner', enabled: false };
const mount = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><SocialTrialPanel /></QueryClientProvider>);
afterEach(cleanup);
beforeEach(() => { mocks.admin = true; mocks.read.mockReset().mockResolvedValue([{ ...feed }]); mocks.write.mockReset().mockImplementation(async ({ data }) => data.enabled); });
describe('admin social trial', () => {
 it('loads nothing until opened, then saves both directions', async () => {
  mount(); expect(mocks.read).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Bluesky & YouTube' }));
  const control = await screen.findByRole('switch', { name: 'Bluesky and YouTube for Test feed' });
  fireEvent.click(control);
  await waitFor(() => expect(control).toHaveAttribute('aria-checked', 'true'));
  expect(mocks.write).toHaveBeenCalledWith({ data: { topicId: 'f', enabled: true } });
  fireEvent.click(control);
  await waitFor(() => expect(control).toHaveAttribute('aria-checked', 'false'));
  expect(mocks.write).toHaveBeenCalledWith({ data: { topicId: 'f', enabled: false } });
 });
 it('keeps the previous state after failure and offers Retry', async () => {
  mocks.write.mockRejectedValueOnce(new Error('failed'));
  mount(); fireEvent.click(screen.getByRole('button', { name: 'Bluesky & YouTube' }));
  const control = await screen.findByRole('switch', { name: 'Bluesky and YouTube for Test feed' });
  fireEvent.click(control);
  expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't change access.");
  expect(control).toHaveAttribute('aria-checked', 'false');
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await waitFor(() => expect(control).toHaveAttribute('aria-checked', 'true'));
 });
 it('makes ordinary admins read-only', async () => {
  mocks.admin = false; mount(); fireEvent.click(screen.getByRole('button', { name: 'Bluesky & YouTube' }));
  expect(await screen.findByRole('switch')).toBeDisabled();
 });
});
const caller = (roles: string[], error = null) => {
 const eq = vi.fn().mockResolvedValue({ data: roles.map((role) => ({ role })), error });
 return { from: vi.fn(() => ({ select: vi.fn(() => ({ eq })) })) } as unknown as SupabaseClient<Database>;
};
describe('server trial permissions', () => {
 it('allows only superadmins to change trials', async () => {
  await expect(requireTrialAdmin(caller(['superadmin']), 'actor', true)).resolves.toBeUndefined();
  await expect(requireTrialAdmin(caller(['admin']), 'actor', true)).rejects.toThrow('Not allowed');
  await expect(requireTrialAdmin(caller(['user']), 'actor', true)).rejects.toThrow('Not allowed');
 });
 it('lets admins read and refuses other accounts', async () => {
  await expect(requireTrialAdmin(caller(['admin']), 'actor')).resolves.toBeUndefined();
  await expect(requireTrialAdmin(caller([]), 'actor')).rejects.toThrow('Not allowed');
 });
});
