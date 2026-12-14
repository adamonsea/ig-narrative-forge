import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
import { DuplicateChecks } from "@/components/events/DuplicateChecks";

afterEach(() => { cleanup(); rpc.mockReset(); });

const check = {
  event_id: "a", other_event_id: "b", title: "Christmas Farmers Market", other_title: "Eastbourne Christmas Farmers Market",
  start_date: "2026-12-19", start_time: "09:00:00", other_start_time: null, location: "Towner", other_location: null,
  source_name: "Visit Eastbourne", other_source_name: "Towner",
};

const mount = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <DuplicateChecks topicId="t1" today="2026-12-14" />
  </QueryClientProvider>,
);

describe("DuplicateChecks", () => {
  it("sends the owner's Same event decision for that pair", async () => {
    rpc.mockImplementation(async (name: string) => (name === "get_event_duplicate_checks" ? { data: [check], error: null } : { data: true, error: null }));
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Same event" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("decide_event_duplicate", {
      p_topic_id: "t1", p_event_id: "a", p_other_event_id: "b", p_decision: "same",
    }));
  });
  it("shows nothing when no pairs need checking", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    const { container } = mount();
    await waitFor(() => expect(rpc).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });
});
