import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ShortCard } from "@/components/feed/ShortCard";

const item = { id: "1", platform: "youtube", external_id: "abc123", account_name: "Town News", title: "Pier at dawn", url: "https://www.youtube.com/shorts/abc123", thumbnail_url: "https://i.ytimg.com/vi/abc123/hqdefault.jpg", published_at: "2026-12-21T10:00:00Z" };

describe("Short card", () => {
  it("loads nothing from YouTube until the reader taps play, and always links to YouTube", () => {
    const { container } = render(<ShortCard item={item} />);
    expect(container.querySelector("iframe")).toBeNull();
    expect(screen.getByRole("link", { name: "Watch on YouTube" })).toHaveAttribute("href", item.url);
    fireEvent.click(screen.getByRole("button", { name: "Play: Pier at dawn" }));
    const frame = container.querySelector("iframe");
    expect(frame?.getAttribute("src")).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/abc123\?/);
    expect(frame?.getAttribute("referrerpolicy")).toBe("strict-origin-when-cross-origin");
    expect(screen.queryByRole("button", { name: "Play: Pier at dawn" })).toBeNull();
    expect(screen.getByRole("link", { name: "Watch on YouTube" })).toBeInTheDocument();
  });
});
