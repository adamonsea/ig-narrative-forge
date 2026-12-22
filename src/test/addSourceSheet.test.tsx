import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AddSourceSheet } from "@/components/sources/AddSourceSheet";
import { isYouTubeLink, parseChannelInput } from "@/lib/socialSources";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: vi.fn() }, from: vi.fn() } }));
const addChannel = vi.fn();
vi.mock("@/hooks/useAddChannel", () => ({ useAddChannel: () => addChannel }));
vi.mock("@/hooks/useTrustGuard", () => ({ useTrustGuard: () => () => "allowed" }));
vi.mock("@/components/events/EventSources", () => ({ EventSourceAddPanel: () => null }));
vi.mock("@/components/sources/SourceFinder", () => ({ SourceFinder: () => null }));
vi.mock("@/components/sources/ShopSuggestions", () => ({ ShopSuggestions: () => null }));

vi.mock("@/hooks/useTopicSocial", () => ({ useTopicSocial: () => ({ social: { enabled: true } }) }));
afterEach(() => { cleanup(); addChannel.mockReset(); });

function open(onAddNews: (v: { name: string; url: string }) => Promise<boolean>, onChannelAdded = vi.fn()) {
  render(<QueryClientProvider client={new QueryClient()}><TooltipProvider>
    <AddSourceSheet open onOpenChange={vi.fn()} topicId="feed-one" finder={null} onAddNews={onAddNews as never} onEventsSaved={vi.fn()} onChannelAdded={onChannelAdded} />
  </TooltipProvider></QueryClientProvider>);
}

describe("adding a news source", () => {
  it("goes straight to Add with no check to wait for, and saves the link without tracking codes", async () => {
    const onAddNews = vi.fn().mockResolvedValue(true);
    open(onAddNews);
    fireEvent.change(screen.getByLabelText("Link or @handle"), { target: { value: "www.pwc.com/us/en/library.html?utm_source=x&utm_medium=y" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByLabelText("Name")).toHaveValue("Pwc");
    expect(screen.queryByText(/Checking/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Add$/ }));
    await waitFor(() => expect(onAddNews).toHaveBeenCalledOnce());
    expect(onAddNews.mock.calls[0]?.[0]).toMatchObject({ name: "Pwc", url: "https://www.pwc.com/us/en/library.html" });
  });

  it("says so inline when the source could not be saved", async () => {
    open(vi.fn().mockResolvedValue(false));
    fireEvent.change(screen.getByLabelText("Link or @handle"), { target: { value: "https://example.com/news" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: /^Add$/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't add this source. Check the link, then try again.");
  });

  it("follows a YouTube channel link as a channel, never as a website", async () => {
    addChannel.mockResolvedValueOnce({ ok: true, name: "Eastbourne Life" });
    const onAddNews = vi.fn();
    const onChannelAdded = vi.fn();
    open(onAddNews, onChannelAdded);
    fireEvent.change(screen.getByLabelText("Link or @handle"), { target: { value: "https://youtube.com/@eastbournelife?si=5Z5yHBwQod_Xq9sf" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(addChannel).toHaveBeenCalledOnce());
    expect(parseChannelInput(String(addChannel.mock.calls[0]?.[0]))).toEqual({ handle: "@eastbournelife" });
    expect(screen.queryByLabelText("Name")).toBeNull();
    expect(onAddNews).not.toHaveBeenCalled();
    await waitFor(() => expect(onChannelAdded).toHaveBeenCalledWith("Eastbourne Life"));
  });

  it("asks which platform for a bare @handle, then follows it", async () => {
    addChannel.mockResolvedValue({ ok: true, name: "Town channel" });
    open(vi.fn());
    fireEvent.change(screen.getByLabelText("Link or @handle"), { target: { value: "@town" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(addChannel).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /^YouTube$/ }));
    await waitFor(() => expect(addChannel).toHaveBeenCalledWith("@town", "youtube"));
  });
  it("recognises a Bluesky handle without treating it as a website", async () => {
    addChannel.mockResolvedValue({ ok: true, name: "Town reporter" });
    const news = vi.fn();
    open(news);
    fireEvent.change(screen.getByLabelText("Link or @handle"), { target: { value: "@town.bsky.social" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(addChannel).toHaveBeenCalledWith("@town.bsky.social", "bluesky"));
    expect(news).not.toHaveBeenCalled();
  });

  it("refuses a YouTube link that is not a channel", async () => {
    addChannel.mockClear();
    open(vi.fn());
    fireEvent.change(screen.getByLabelText("Link or @handle"), { target: { value: "https://www.youtube.com/watch?v=abc123" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That isn't a channel. Paste a channel link or @handle.");
    expect(addChannel).not.toHaveBeenCalled();
  });
});

describe("YouTube links", () => {
  it("are recognised whatever the address form, and nothing else is", () => {
    for (const y of ["https://youtube.com/@a?si=x", "m.youtube.com/channel/UCx", "https://youtu.be/abc", "www.youtube.com/watch?v=1"]) expect(isYouTubeLink(y)).toBe(true);
    for (const n of ["https://eastbourne.news", "https://notyoutube.com/@a", "https://example.com/youtube.com", ""]) expect(isYouTubeLink(n)).toBe(false);
  });
});
