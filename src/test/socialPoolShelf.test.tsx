import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

const setItemStatus = vi.hoisted(() => vi.fn(async () => true));
const base = { topic_id: "f", source_id: "s", external_id: "x", account_name: "Town Reporter", url: "https://bsky.app/p", thumbnail_url: null, published_at: new Date().toISOString() };
const items = vi.hoisted(() => [] as Record<string, unknown>[]);
vi.mock("@/hooks/useTopicSocial", () => ({ useTopicSocial: () => ({ social: { enabled: true, sources: [], items }, setItemStatus }) }));
import { SocialPoolShelf } from "@/components/topic-pipeline/SocialPoolShelf";

describe("social items on the Desk", () => {
  it("holds Bluesky posts for the owner's OK under a Bluesky label, apart from Shorts", () => {
    items.splice(0, items.length,
      { ...base, id: "a", platform: "bluesky", title: "Post one", status: "pool" }, { ...base, id: "b", platform: "bluesky", title: "Post two", status: "pool" },
      { ...base, id: "c", platform: "youtube", title: "A Short", status: "pool" });
    render(<SocialPoolShelf topicId="f" />);
    const posts = screen.getByRole("region", { name: "2 posts need your OK" });
    expect(within(posts).getAllByText("Bluesky")).toHaveLength(2);
    expect(screen.getByRole("region", { name: "1 Short needs your OK" })).toBeInTheDocument();
    fireEvent.click(within(posts).getAllByRole("button", { name: "Approve" })[0]!);
    expect(setItemStatus).toHaveBeenCalledWith("a", "approved");
    fireEvent.click(within(posts).getAllByRole("button", { name: "Skip" })[1]!);
    expect(setItemStatus).toHaveBeenCalledWith("b", "skipped");
  });
  it("pins a post a reader reported, still showing, with one-tap Hide", () => {
    items.splice(0, items.length, { ...base, id: "r", platform: "bluesky", title: "Reported post", status: "approved", reported_at: new Date().toISOString() });
    render(<SocialPoolShelf topicId="f" />);
    const block = screen.getByRole("region", { name: "A reader reported 1 post" });
    fireEvent.click(within(block).getByRole("button", { name: "Hide" }));
    expect(setItemStatus).toHaveBeenCalledWith("r", "skipped");
  });
});
