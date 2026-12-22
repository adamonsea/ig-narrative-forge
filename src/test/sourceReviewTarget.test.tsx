import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SourceShelves, type SourceShelvesProps } from "@/components/sources/SourceShelves";

vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: { queryKey: string[] }) => ({
    data: queryKey[0] === "source-rhythm"
      ? [{ source_id: "news-1", added_at: "2026-12-01T00:00:00Z", last_arrival_at: "2026-12-14T00:00:00Z", arrival_days: ["2026-12-14"], last7: [0, 0, 0, 0, 0, 0, 1] }]
      : [],
  }),
}));
vi.mock("@/components/events/EventSources", () => ({
  host: (url: string) => new URL(url).hostname,
  useEventSourcesDeck: () => ({
    sources: [{ id: "event-1", name: "Venue events", url: "https://venue.example/events", kind: "whats_on_page", auto_publish: false, is_active: true, last_checked_at: "2026-12-14T00:00:00Z", last_error: null, consecutive_empty_checks: 0, upcoming: 2, dots: [0, 0, 0, 0, 0, 0, 1], verdict: { health: "healthy", label: "Flowing", reason: "2 events coming up." } }],
    busy: null,
  }),
  EventSourcePanel: ({ source, onClose }: { source: { id: string } | null; onClose: () => void }) => source ? <div>Event drawer {source.id}<button onClick={onClose}>Close event</button></div> : null,
}));
vi.mock("@/components/sources/NewsSourcePanel", () => ({
  NewsSourcePanel: ({ source, onClose }: { source: { id: string } | null; onClose: () => void }) => source ? <div>News drawer {source.id}<button onClick={onClose}>Close news</button></div> : null,
}));
vi.mock("@/components/sources/SourceCard", () => ({
  SourceCard: ({ name, onOpen }: { name: string; onOpen: () => void }) => <button onClick={onOpen}>{name}</button>,
  SourceIcon: () => null,
  hostOf: () => "news.example",
}));
vi.mock("@/components/sources/SourceGatherControl", () => ({ SourceGatherControl: () => null }));
vi.mock("@/components/sources/SocialSourcesShelf", () => ({ SocialSourcesShelf: () => <section aria-label="YouTube">YouTube</section> }));

afterEach(cleanup);

const props = {
  topicId: "topic-1",
  sources: [{ id: "news-1", source_name: "Local news", feed_url: "https://news.example/feed", canonical_domain: "news.example", is_active: true, last_scraped_at: null }],
  loading: false,
  eventsReloadKey: 0,
  gatheringId: null,
  manual: { view: { phase: "ready" }, status: null } as never,
  testingId: null,
  onGather: vi.fn(), onArchive: vi.fn(), onRestore: vi.fn(), onRemove: vi.fn(), onSave: vi.fn(), onTest: vi.fn(), onBackfill: vi.fn(),
} satisfies Omit<SourceShelvesProps, "reviewSource" | "onReviewClose">;

describe("source review target", () => {
  it("waits for the selected source and opens only its drawer", async () => {
    const onReviewClose = vi.fn();
    render(<SourceShelves {...props} reviewSource={{ id: "event-1", kind: "events" }} onReviewClose={onReviewClose} />);
    expect(await screen.findByText("Event drawer event-1")).toBeVisible();
    expect(screen.queryByText(/News drawer/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close event" }));
    expect(onReviewClose).toHaveBeenCalledOnce();
  });

  it("never opens an id that is not loaded in this feed", () => {
    render(<SourceShelves {...props} reviewSource={{ id: "other-feed-source", kind: "events" }} />);
    expect(screen.queryByText(/drawer/)).not.toBeInTheDocument();
  });
});
