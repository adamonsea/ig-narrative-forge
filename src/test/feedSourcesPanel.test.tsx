import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));

import { FeedSourcesPanel, matchesFeed, needsLook, type AdminFeedSources, type AdminSource } from "@/components/admin/FeedSourcesPanel";

const source = (over: Partial<AdminSource>): AdminSource => ({
  id: "s1", kind: "news", name: "The Trek", url: "https://thetrek.co/feed/", active: true, last_run_at: "2026-12-20T10:40:00Z",
  last_stored: 0, last_method: "rss", last_error: null, stored_7d: 0, runs_7d: 4, health: "healthy", health_reason: null, ...over,
});
const feed: AdminFeedSources = {
  topic_id: "t1", name: "Adventure Travel Dispatch", slug: "adventure", owner: "owner@example.com",
  sources: [source({}), source({ id: "s2", name: "Climbing", stored_7d: 28, last_stored: 7 })],
};
const show = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><FeedSourcesPanel /></QueryClientProvider>);

describe("customer sources in super admin", () => {
  beforeEach(() => { rpc.mockReset(); rpc.mockResolvedValue({ data: [feed], error: null }); });

  it("is collapsed by default and loads nothing until opened", () => {
    show();
    expect(screen.getByRole("button", { name: "Customer sources" }).getAttribute("aria-expanded")).toBe("false");
    expect(rpc).not.toHaveBeenCalled();
    expect(screen.queryByText("Adventure Travel Dispatch")).toBeNull();
  });

  it("opens to feeds, each collapsed, then that feed's sources with the ones to check first", async () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Customer sources" }));
    const row = await screen.findByRole("button", { name: /Adventure Travel Dispatch/ });
    expect(rpc).toHaveBeenCalledWith("admin_feed_sources");
    expect(row.textContent).toContain("owner@example.com · 2 sources · 0 credits · 1 to check");
    expect(screen.queryByText("The Trek")).toBeNull();
    fireEvent.click(row);
    const links = screen.getAllByRole("link").map((a) => a.textContent);
    expect(links).toEqual(["The Trek", "Climbing"]);
    expect(screen.getByText("Nothing in 7 days")).toBeTruthy();
  });

  it("flags only switched-on sources that are broken, erroring or empty all week", () => {
    expect(needsLook(source({}))).toBe(true);
    expect(needsLook(source({ stored_7d: 3 }))).toBe(false);
    expect(needsLook(source({ stored_7d: 3, last_error: "HTTP 403" }))).toBe(true);
    expect(needsLook(source({ health: "broken", stored_7d: 3 }))).toBe(true);
    expect(needsLook(source({ active: false, health: "broken" }))).toBe(false);
    expect(needsLook(source({ runs_7d: 0 }))).toBe(false);
  });

  it("filters by feed, customer or source", () => {
    expect(matchesFeed(feed, "trek")).toBe(true);
    expect(matchesFeed(feed, "OWNER@")).toBe(true);
    expect(matchesFeed(feed, "eastbourne")).toBe(false);
  });
});
