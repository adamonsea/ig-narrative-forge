import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AgencyEnquiryDialog } from '@/components/pricing/AgencyEnquiryDialog';
import { AGENCY_MEETING_URL } from '@/lib/agencyEnquiry';

const submit = vi.hoisted(() => vi.fn());
vi.mock('@tanstack/react-start', () => ({ useServerFn: () => submit }));
vi.mock('@/lib/agencyEnquiry.functions', () => ({ submitAgencyEnquiry: vi.fn() }));
vi.mock('@/lib/router-compat', () => ({ Link: ({ to, children }: { to: string; children: React.ReactNode }) => <a href={to}>{children}</a> }));

const originalLocation = window.location;
afterEach(() => {
  cleanup();
  Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
  vi.clearAllMocks();
});

function openForm() {
  const assign = vi.fn();
  Object.defineProperty(window, 'location', { configurable: true, value: { assign } });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>
    <AgencyEnquiryDialog open onOpenChange={vi.fn()} />
  </QueryClientProvider>);
  fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Adam' } });
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'adam@fromcuratr.com' } });
  fireEvent.change(screen.getByLabelText('Agency name'), { target: { value: 'Example agency' } });
  fireEvent.change(screen.getByLabelText('Your agency and customers'), { target: { value: 'Independent publishers.' } });
  return assign;
}

describe('agency meeting hand-off', () => {
  it('opens the calendar only after the meeting enquiry is saved', async () => {
    let save: ((value: { saved: true }) => void) | undefined;
    submit.mockImplementation(() => new Promise((resolve) => { save = resolve; }));
    const assign = openForm();
    fireEvent.click(screen.getByRole('radio', { name: 'Face-to-face meeting' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send and choose a time' }));
    await waitFor(() => expect(submit).toHaveBeenCalledOnce());
    expect(assign).not.toHaveBeenCalled();
    save?.({ saved: true });
    await waitFor(() => expect(assign).toHaveBeenCalledWith(AGENCY_MEETING_URL));
    expect(screen.getByRole('link', { name: 'Choose a time' })).not.toHaveAttribute('target');
  });
  it('keeps callback enquiries in the modal', async () => {
    submit.mockResolvedValue({ saved: true });
    const assign = openForm();
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '020 7946 0958' } });
    fireEvent.click(screen.getByRole('button', { name: 'Request a callback' }));
    await screen.findByText('You’ve asked us to call you.');
    expect(assign).not.toHaveBeenCalled();
  });
  it('does not open the calendar when saving fails', async () => {
    submit.mockRejectedValue(new Error('Save failed'));
    const assign = openForm();
    fireEvent.click(screen.getByRole('radio', { name: 'Face-to-face meeting' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send and choose a time' }));
    await screen.findByText('Your enquiry could not be saved. Please try again.');
    expect(assign).not.toHaveBeenCalled();
  });
});