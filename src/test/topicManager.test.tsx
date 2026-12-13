import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps, ReactNode } from "react";
import { TopicManager } from "@/components/TopicManager";
import type { FeedCardStats } from "@/components/dashboard/FeedStatsCard";

const mock = vi.hoisted(() => ({
  navigate: vi.fn(),
  order: vi.fn(),
  signupsEq: vi.fn(),
  sourcesEq: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("@/lib/router-compat", () => ({
  Link: ({ to, children, ...props }: ComponentProps<"a"> & { to: string; children: ReactNode }) =>
    <a href={to} {...props}>{children}</a>,
  useNavigate: () => mock.navigate,
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "owner-test" } }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/components/CreateTopicDialog", () => ({ CreateTopicDialog: () => null }));
vi.mock("@/components/topics/FeedSafetyDialog", () => ({ FeedSafetyDialog: () => null }));
vi.mock("@/components/topics/FeedBackupsDialog", () => ({ FeedBackupsDialog: () => null }));
vi.mock("@/components/ui/confirmation-dialog", () => ({ ConfirmationDialog: () => null }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      if (table === "topics") {
        return {
          select: () => ({ eq: () => ({ eq: () => ({ order: mock.order }) }) }),
          update: () => ({ eq: vi.fn().mockResolvedValue({ error: null }) }),
        };
      }
      if (table === "topic_newsletter_signups") {
        return { select: () => ({ in: () => ({ eq: mock.signupsEq }) }) };
      }
      if (table === "content_sources") {
        return { select: () => ({ in: () => ({ eq: mock.sourcesEq }) }) };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
    rpc: mock.rpc,
  },
}));

const stats: FeedCardStats = {
  topic_id: "feed-test",
  reading_now: 0,
  reads_week: 12,
  reads_prev_week: 8,
  reads_daily: null,
  first_read_date: "2026-01-01",
  top_story_id: null,
  top_story_title: null,
  top_story_image: null,
  top_story_reads: null,
  subscribers_total: 1,
  subscribers_week: 1,
  email_subscribers: 1,
  push_subscribers: 0,
  registrants_total: 0,
  installs_total: 0,
  published_week: 4,
  sources_count: 2,
  arrivals_count: 0,
  readers_today: 1,
  readers_week: 5,
  readers_prev_week: 3,
  weekly_reads: [0, 1, 0, 2, 0, 1, 1],
  best_prior_day: null,
  best_day_date: null,
  best_day_reads: null,
  median_story_reads: null,
  reads_total: 20,
  published_total: 10,
  new_referrer: null,
  new_referrer_readers: null,
  return_rate_week: null,
  return_rate_prev: null,
  loyal_reader_days: null,
  new_country: null,
  new_country_readers: null,
  top_weekday: null,
  top_weekday_share: null,
  top_stop_story_id: null,
  top_stop_story_title: null,
  top_stop_rate: null,
  top_stop_seen: null,
  median_stop_rate: null,
  stop_qualifying_stories: null,
  readers_month: 18,
  reads_month: 40,
  published_month: 12,
  top_sources: null,
};

async function renderFeedCard() {
  render(<TopicManager />);
  const openFeed = await screen.findByRole("link", { name: "Open Eastbourne" });
  await screen.findByRole("button", { name: "7 days" });
  return openFeed;
}

describe("dashboard feed card interactions", () => {
  beforeEach(() => {
    mock.order.mockResolvedValue({
      data: [{
        id: "feed-test",
        name: "Eastbourne",
        description: "Local news",
        topic_type: "regional",
        keywords: [],
        slug: "eastbourne",
        is_active: true,
        is_public: true,
        created_at: "2026-01-01T00:00:00Z",
        branding_config: {},
      }],
      error: null,
    });
    mock.signupsEq.mockResolvedValue({ data: [], error: null });
    mock.sourcesEq.mockResolvedValue({ data: [], error: null });
    mock.rpc.mockImplementation((name: string) => Promise.resolve({
      data: name === "get_dashboard_feed_cards" ? [stats] : [],
      error: null,
    }));
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("keeps card navigation separate from the feed menu", async () => {
    const openFeed = await renderFeedCard();
    expect(openFeed).toHaveAttribute("href", "/dashboard/topic/eastbourne");
    expect(screen.getByRole("link", { name: "View Eastbourne" })).toHaveAttribute("href", "/feed/eastbourne");

    const menu = screen.getByRole("button", { name: "More actions for Eastbourne" });
    expect(menu.closest("a")).toBeNull();
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(mock.navigate).not.toHaveBeenCalled();

    fireEvent.click(await screen.findByRole("menuitem", { name: "Reviews" }));
    expect(mock.navigate).toHaveBeenCalledWith("/dashboard/topic/eastbourne/settings/extras#period-reviews");
    expect(mock.navigate).not.toHaveBeenCalledWith("/dashboard/topic/eastbourne");
  });

  it("changes the figures period and opens subscriber detail without opening the feed", async () => {
    await renderFeedCard();
    fireEvent.click(screen.getByRole("button", { name: "30 days" }));
    expect(screen.getByRole("button", { name: "30 days" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "7 days" })).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(screen.getByRole("button", { name: "1 subscribers" }));
    expect(await screen.findByText("1 email")).toBeVisible();
    expect(mock.navigate).not.toHaveBeenCalled();
  });
});
