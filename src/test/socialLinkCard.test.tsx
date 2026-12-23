import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const rpc = vi.hoisted(() => vi.fn(async () => ({ error: null })));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
import { SocialLinkCard } from "@/components/feed/SocialLinkCard";

const fb = { id: "link-1", platform: "facebook", url: "https://www.facebook.com/reel/1708261330373296/", external_id: "1708261330373296", kind: "reel", headline: "Council leader on the new bus route", posted_by: "Town Council", yt_title: null, yt_thumbnail_url: null, added_at: "2026-12-23T09:00:00Z" };

describe("Picked social post card", () => {
  it("asks nothing of the platform before the tap", () => {
    const { container } = render(<SocialLinkCard link={fb} />);
    expect(container.querySelector("iframe")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(container.innerHTML).not.toMatch(/src="[^"]*(facebook|fbcdn|instagram)/);
    expect(screen.getByRole("heading", { name: fb.headline })).toBeInTheDocument();
    expect(screen.getByText("Posted by Town Council")).toBeInTheDocument();
    expect(screen.getByText("Loads from Facebook, which may set cookies.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View on Facebook" })).toHaveAttribute("href", fb.url);
  });
  it("opens the platform's own player in the same card on tap, from an address we built", () => {
    const { container } = render(<SocialLinkCard link={fb} />);
    fireEvent.click(screen.getByRole("button", { name: "Play video" }));
    expect(container.querySelector("iframe")?.getAttribute("src")).toBe("https://www.facebook.com/plugins/video.php?href=https%3A%2F%2Fwww.facebook.com%2Freel%2F1708261330373296%2F&show_text=false");
    expect(screen.getByRole("heading", { name: fb.headline })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View on Facebook" })).toBeInTheDocument();
  });
  it("says Show post for a post and keeps View on Instagram when the player can't be built", () => {
    render(<SocialLinkCard link={{ ...fb, platform: "instagram", kind: "post", url: "https://example.com/p/x/" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Show post" }));
    expect(screen.getByText("This post can't be shown here.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View on Instagram" })).toBeInTheDocument();
  });
  it("reports to the owner and leaves the post showing", async () => {
    render(<SocialLinkCard link={fb} />);
    fireEvent.click(screen.getByRole("button", { name: /Report this post/ }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Reported"));
    expect(rpc).toHaveBeenCalledWith("report_social_link", { p_link_id: "link-1" });
    expect(screen.getByRole("link", { name: "View on Facebook" })).toBeInTheDocument();
  });
});
