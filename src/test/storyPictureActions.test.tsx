import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StoryDrawer, type PublishedStory } from "@/components/topic-pipeline/StoryDrawer";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: vi.fn() } }));
vi.mock("@/components/ImageModelSelector", () => ({ ImageModelSelector: () => null }));
vi.mock("@/components/LinkEditor", () => ({ LinkEditor: () => null }));
vi.mock("@/components/reels/ReelExportButton", () => ({ ReelExportButton: () => null }));
vi.mock("@/components/picture-edit/StoryPictureEditor", () => ({ StoryPictureEditor: () => null }));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const story: PublishedStory = {
  id: "story-picture",
  title: "An illustrated story",
  status: "published",
  is_published: true,
  created_at: "2026-12-13T10:00:00Z",
  updated_at: "2026-12-13T10:00:00Z",
  slides: [],
  cover_illustration_url: "https://example.com/picture.webp",
  animated_illustration_url: "https://example.com/animation.mp4",
};

describe("story picture tidy-up actions", () => {
  it("asks before deleting and keeps a failed deletion beside the picture controls", async () => {
    const deleteAnimation = vi.fn().mockRejectedValue(new Error("private deletion detail"));
    const noop = vi.fn();
    render(<StoryDrawer story={story} open onOpenChange={noop} sourceLabel="Original source"
      illustrationStyle="house" generating={false} animating={false} publishing={false}
      onGenerateIllustration={noop} onAnimate={noop} onDeleteAnimation={deleteAnimation} onDeleteIllustration={noop}
      onReel={noop} onPublishNow={noop} onUnpublish={noop} onArchive={noop} onDelete={noop} onRefresh={noop} />);

    const actions = screen.getByRole("button", { name: "Picture actions" });
    fireEvent.keyDown(actions, { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Delete animation" }));
    expect(deleteAnimation).not.toHaveBeenCalled();

    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Couldn't delete this animation.")).toBeVisible();
    expect(deleteAnimation).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/private deletion detail/)).not.toBeInTheDocument();
  });
});
