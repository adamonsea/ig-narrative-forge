import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { EventSourceAddPanel } from "@/components/events/EventSources";

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke } } }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

afterEach(cleanup);
beforeEach(() => invoke.mockReset());

const preview = (overrides = {}) => ({
  kind: "whats_on_page", found: 0, excluded: 0, name: "Venue calendar", error: null, examples: [], ...overrides,
});

function open(onSaved = vi.fn()) {
  render(<QueryClientProvider client={new QueryClient()}>
    <EventSourceAddPanel topicId="feed-one" url="https://example.com/events?where=local" onSaved={onSaved} />
  </QueryClientProvider>);
  return onSaved;
}

describe("adding event sources", () => {
  it("lets an owner name and add a readable source with no upcoming dates", async () => {
    invoke.mockResolvedValueOnce({ data: preview(), error: null })
      .mockResolvedValueOnce({ data: { success: true, kind: "whats_on_page" }, error: null });
    const onSaved = open();
    expect(await screen.findByLabelText("Name")).toHaveValue("Venue calendar");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "My venue" } });
    fireEvent.click(screen.getByRole("button", { name: /^Add$/ }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(invoke).toHaveBeenLastCalledWith("scrape-whats-on", { body: {
      action: "save", topicId: "feed-one", url: "https://example.com/events?where=local", name: "My venue", kind: "whats_on_page",
    } });
  });

  it("does not offer Add when the page could not be read", async () => {
    invoke.mockResolvedValue({ data: preview({ error: "This page could not be checked. Try again." }), error: null });
    open();
    expect(await screen.findByRole("button", { name: /^Try again$/ })).toBeEnabled();
    expect(screen.queryByRole("button", { name: /^Add$/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();
  });

  it("keeps populated sources addable", async () => {
    invoke.mockResolvedValue({ data: preview({ found: 2 }), error: null });
    open();
    expect(await screen.findByRole("button", { name: /^Add$/ })).toBeEnabled();
  });

  it("keeps sources with out-of-area events addable for owner review", async () => {
    invoke.mockResolvedValue({ data: preview({ excluded: 2 }), error: null });
    open();
    expect(await screen.findByRole("button", { name: /^Add$/ })).toBeEnabled();
  });

  it("allows retrying a failed read before adding", async () => {
    invoke.mockResolvedValueOnce({ data: preview({ error: "This page could not be checked. Try again." }), error: null })
      .mockResolvedValueOnce({ data: preview(), error: null });
    open();
    fireEvent.click(await screen.findByRole("button", { name: /^Try again$/ }));
    expect(await screen.findByRole("button", { name: /^Add$/ })).toBeEnabled();
    expect(invoke).toHaveBeenCalledTimes(2);
  });
});