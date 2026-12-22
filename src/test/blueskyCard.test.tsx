import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const rpc = vi.hoisted(() => vi.fn(async () => ({ error: null })));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
import { BlueskyCard } from "@/components/feed/BlueskyCard";

const text = "Road closed at the pier.\n\nBack open by 6pm";
const item = { id: "item-1", platform: "bluesky", external_id: "at://did:plc:x/app.bsky.feed.post/1", account_name: "Town Reporter", account_handle: "reporter.example", title: text,
  url: "https://bsky.app/profile/did:plc:x/post/1", thumbnail_url: null, published_at: "2026-12-22T10:00:00Z", linked_url: "https://www.example.com/story" };

describe("Bluesky card", () => {
  it("shows the words exactly as posted, who posted them, the link and View on Bluesky", () => {
    const { container } = render(<BlueskyCard item={item} />);
    expect(container.querySelector("p.whitespace-pre-wrap")?.textContent).toBe(text);
    expect(screen.getByText("@reporter.example")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "example.com" })).toHaveAttribute("href", item.linked_url);
    expect(screen.getByRole("link", { name: "View on Bluesky" })).toHaveAttribute("href", item.url);
  });
  it("reports to the owner and leaves the post showing", async () => {
    render(<BlueskyCard item={item} />);
    fireEvent.click(screen.getByRole("button", { name: /Report this post/ }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Reported"));
    expect(rpc).toHaveBeenCalledWith("report_social_item", { p_item_id: "item-1" });
    expect(screen.getByRole("link", { name: "View on Bluesky" })).toBeInTheDocument();
  });
});
