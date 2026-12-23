import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

const setItemStatus = vi.hoisted(() => vi.fn(async () => true));
const base = { topic_id: "f", source_id: "s", external_id: "x", account_name: "Town Reporter", url: "https://bsky.app/p", thumbnail_url: null, published_at: new Date().toISOString() };
const items = vi.hoisted(() => [] as Record<string, unknown>[]);
vi.mock("@/hooks/useTopicSocial", () => ({ useTopicSocial: () => ({ social: { enabled: true, sources: [], items }, setItemStatus }) }));
const act = vi.hoisted(() => vi.fn(async () => true));
const links = vi.hoisted(() => [] as Record<string, unknown>[]);
vi.mock("@/hooks/useSocialLinks", () => ({ useTopicLinks: () => ({ picked: { enabled: true, links }, act }) }));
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
  it("keeps approved posts and Shorts out of the Story pool", () => {
    items.splice(0, items.length,
      { ...base, id: "live-post", platform: "bluesky", title: "Live post", status: "approved" },
      { ...base, id: "live-short", platform: "youtube", title: "Live Short", status: "approved" });
    render(<SocialPoolShelf topicId="f" />);
    expect(screen.queryByText("Live post")).not.toBeInTheDocument();
    expect(screen.queryByText("Live Short")).not.toBeInTheDocument();
  });
  it("shows approved posts and Shorts in Live now with Remove, not waiting posts", () => {
    items.splice(0, items.length,
      { ...base, id: "live-post", platform: "bluesky", title: "Live post", status: "approved" },
      { ...base, id: "live-short", platform: "youtube", title: "Live Short", status: "approved" },
      { ...base, id: "waiting", platform: "bluesky", title: "Waiting post", status: "pool" });
    render(<SocialPoolShelf topicId="f" area="live" />);
    expect(screen.queryByText("Waiting post")).not.toBeInTheDocument();
    const posts = screen.getByRole("region", { name: "Posts in the feed · 1" });
    expect(within(posts).getByText("Live post")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Shorts in the feed · 1" })).toBeInTheDocument();
    fireEvent.click(within(posts).getByRole("button", { name: "Remove" }));
    expect(setItemStatus).toHaveBeenCalledWith("live-post", "skipped");
  });
  it("keeps a reported post in Live now until the owner hides it", () => {
    items.splice(0, items.length, { ...base, id: "reported", platform: "bluesky", title: "Still live", status: "approved", reported_at: new Date().toISOString() });
    render(<SocialPoolShelf topicId="f" area="live" />);
    expect(screen.getByText("Still live")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Hide" })).not.toBeInTheDocument();
  });
  it("lists picked posts in Live now with a platform label and Remove, and pins a reported one with Hide and Keep", () => {
    items.splice(0, items.length);
    const pick = { id: "p1", platform: "facebook", url: "https://www.facebook.com/reel/1708261330373296/", external_id: "1", kind: "reel", headline: "Bus route video", posted_by: "Town Council", yt_thumbnail_url: null, show_until: "2026-12-30T09:00:00Z", added_at: "2026-12-23T09:00:00Z", reported_at: null };
    links.splice(0, links.length, pick);
    const live = render(<SocialPoolShelf topicId="f" area="live" />);
    const block = screen.getByRole("region", { name: "Picked posts in the feed · 1" });
    expect(within(block).getByText("Facebook")).toBeInTheDocument();
    expect(within(block).getByText("Until 30 Dec")).toBeInTheDocument();
    expect(within(block).queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
    fireEvent.click(within(block).getByRole("button", { name: "Remove" }));
    expect(act).toHaveBeenCalledWith("p1", "remove");
    live.unmount();
    links.splice(0, links.length, { ...pick, reported_at: "2026-12-23T10:00:00Z" });
    render(<SocialPoolShelf topicId="f" />);
    const reported = screen.getByRole("region", { name: "A reader reported 1 post" });
    fireEvent.click(within(reported).getByRole("button", { name: "Keep" }));
    expect(act).toHaveBeenCalledWith("p1", "keep");
    fireEvent.click(within(reported).getByRole("button", { name: "Hide" }));
    expect(act).toHaveBeenCalledWith("p1", "remove");
    links.splice(0, links.length);
  });
});
