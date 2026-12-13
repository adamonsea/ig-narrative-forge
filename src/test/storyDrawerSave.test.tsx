import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StoryDrawer, type PublishedStory } from "@/components/topic-pipeline/StoryDrawer";

const db = vi.hoisted(() => ({ update: vi.fn(), eq: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({ update: db.update }) } }));
vi.mock("@/components/ImageModelSelector", () => ({ ImageModelSelector: () => null }));
vi.mock("@/components/LinkEditor", () => ({ LinkEditor: () => null }));
vi.mock("@/components/reels/ReelExportButton", () => ({ ReelExportButton: () => null }));
vi.mock("@/components/picture-edit/StoryPictureEditor", () => ({ StoryPictureEditor: () => null }));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const story: PublishedStory = {
  id: "story-save",
  title: "A story to edit",
  status: "published",
  is_published: true,
  created_at: "2026-12-13T10:00:00Z",
  updated_at: "2026-12-13T10:00:00Z",
  slides: [{ id: "slide-one", slide_number: 1, content: "Original words", word_count: 2 }],
};

describe("story slide saving", () => {
  it("keeps the edit beside a plain inline error and retries the same save", async () => {
    db.update.mockReturnValue({ eq: db.eq });
    db.eq.mockResolvedValueOnce({ error: new Error("SQL private details") });
    const noop = vi.fn();
    render(<StoryDrawer story={story} open onOpenChange={noop} sourceLabel="Original source"
      illustrationStyle="house" generating={false} animating={false} publishing={false}
      onGenerateIllustration={noop} onAnimate={noop} onDeleteAnimation={noop} onDeleteIllustration={noop}
      onReel={noop} onPublishNow={noop} onUnpublish={noop} onArchive={noop} onDelete={noop} onRefresh={noop} />);

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const text = screen.getByLabelText("Slide 1 text");
    fireEvent.change(text, { target: { value: "The owner's revised words" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Couldn't save this slide.")).toBeVisible();
    expect(screen.queryByText(/SQL private details/)).not.toBeInTheDocument();
    expect(text).toHaveValue("The owner's revised words");

    db.eq.mockResolvedValueOnce({ error: null });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(db.eq).toHaveBeenCalledTimes(2));
    expect(db.update).toHaveBeenLastCalledWith(expect.objectContaining({ content: "The owner's revised words" }));
  });
});
