import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PictureReferenceSetting } from '@/components/billing/PictureReferenceSetting';
import { smallerReferencesFor } from '../../supabase/functions/_shared/rateCard';
const mocks = vi.hoisted(() => ({ admin: true, enabled: true, rpc: vi.fn() }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ isSuperAdmin: mocks.admin }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: mocks.rpc } }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
const mount = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><PictureReferenceSetting /></QueryClientProvider>);
describe('live reference switch', () => {
 it('only offers the switch to a super admin', () => {
  mocks.admin = false;
  mount();
  expect(mocks.rpc).not.toHaveBeenCalled();
  mocks.admin = true;
 });
 it('saves both directions through the guarded RPC and refreshes the size-based price', async () => {
  mocks.enabled = true;
  mocks.rpc.mockImplementation(async (name: string, args?: { p_on: boolean }) => {
   if (name === 'set_smaller_picture_references') { mocks.enabled = args!.p_on; return { error: null }; }
   return { data: { enabled: mocks.enabled, changed_by: 'Adam', changed_at: '2026-12-20T20:00:00Z' }, error: null };
  });
  mount();
  const control = await screen.findByRole('switch', { name: 'Smaller reference pictures (768px)' });
  fireEvent.click(control);
  await waitFor(() => expect(control).toHaveAttribute('aria-checked', 'false'));
  expect(mocks.rpc).toHaveBeenCalledWith('set_smaller_picture_references', { p_on: false });
  expect(screen.getByText('With examples: Standard 4 credits · Premium 21 credits')).toBeInTheDocument();
  fireEvent.click(control);
  await waitFor(() => expect(control).toHaveAttribute('aria-checked', 'true'));
  expect(mocks.rpc).toHaveBeenCalledWith('set_smaller_picture_references', { p_on: true });
  expect(screen.getByText('With examples: Standard 3 credits · Premium 20 credits')).toBeInTheDocument();
 });
 it('reads the setting anew for each next picture, never from a cached constant', async () => {
  const rpc = vi.fn().mockResolvedValueOnce({ data: false, error: null }).mockResolvedValueOnce({ data: true, error: null });
  expect(await smallerReferencesFor({ rpc })).toBe(false);
  expect(await smallerReferencesFor({ rpc })).toBe(true);
  expect(rpc).toHaveBeenCalledTimes(2);
 });
 it('refuses to guess a price when the live setting cannot be read', async () => {
  await expect(smallerReferencesFor({ rpc: vi.fn().mockResolvedValue({ data: null, error: new Error() }) })).rejects.toThrow('Picture reference setting unavailable');
 });
});
