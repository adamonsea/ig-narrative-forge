import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DeskHealthNotice, deskReviewPath } from "@/components/health/DeskHealthNotice";

const mocks = vi.hoisted(() => ({ navigate: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/router-compat", () => ({ useNavigate: () => mocks.navigate }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: mocks.rpc } }));

afterEach(() => { cleanup(); vi.clearAllMocks(); window.history.replaceState({}, "", "/"); });

describe("Desk source review", () => {
  it("opens the affected event source rather than promising a fix", async () => {
    window.history.replaceState({}, "", "/dashboard/topic/test-feed?tab=feed");
    mocks.rpc.mockResolvedValue({ data: [{ status: "amber", owner_action: "1 event source needs attention", review_source_id: "event-1", review_source_kind: "events" }], error: null });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><DeskHealthNotice topicId="topic-1" /></QueryClientProvider>);

    const review = await screen.findByRole("button", { name: "Review" });
    expect(screen.queryByRole("button", { name: "Fix" })).not.toBeInTheDocument();
    fireEvent.click(review);
    expect(mocks.navigate).toHaveBeenCalledWith("/dashboard/topic/test-feed?tab=sources&source=event-1&sourceKind=events");
  });

  it("preserves unrelated link state and leaves the target off general source reviews", () => {
    expect(deskReviewPath("/dashboard/topic/test-feed", "?tab=feed&section=general", { review_source_id: null, review_source_kind: null }))
      .toBe("/dashboard/topic/test-feed?tab=sources&section=general");
  });
});
