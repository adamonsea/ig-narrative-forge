import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AddSourceSheet } from "@/components/sources/AddSourceSheet";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: vi.fn() }, from: vi.fn() } }));
vi.mock("@/hooks/useTrustGuard", () => ({ useTrustGuard: () => () => "allowed" }));
vi.mock("@/components/events/EventSources", () => ({ EventSourceAddPanel: () => null }));
vi.mock("@/components/sources/SourceFinder", () => ({ SourceFinder: () => null }));
vi.mock("@/components/sources/ShopSuggestions", () => ({ ShopSuggestions: () => null }));

afterEach(cleanup);

function open(onAddNews: (v: { name: string; url: string }) => Promise<boolean>) {
  render(<QueryClientProvider client={new QueryClient()}><TooltipProvider>
    <AddSourceSheet open onOpenChange={vi.fn()} topicId="feed-one" finder={null} onAddNews={onAddNews as never} onEventsSaved={vi.fn()} />
  </TooltipProvider></QueryClientProvider>);
}

describe("adding a news source", () => {
  it("goes straight to Add with no check to wait for, and saves the link without tracking codes", async () => {
    const onAddNews = vi.fn().mockResolvedValue(true);
    open(onAddNews);
    fireEvent.change(screen.getByLabelText("Link"), { target: { value: "www.pwc.com/us/en/library.html?utm_source=x&utm_medium=y" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByLabelText("Name")).toHaveValue("Pwc");
    expect(screen.queryByText(/Checking/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Add$/ }));
    await waitFor(() => expect(onAddNews).toHaveBeenCalledOnce());
    expect(onAddNews.mock.calls[0]?.[0]).toMatchObject({ name: "Pwc", url: "https://www.pwc.com/us/en/library.html" });
  });

  it("says so inline when the source could not be saved", async () => {
    open(vi.fn().mockResolvedValue(false));
    fireEvent.change(screen.getByLabelText("Link"), { target: { value: "https://example.com/news" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: /^Add$/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't add this source. Check the link, then try again.");
  });
});
