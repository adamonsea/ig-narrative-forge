import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StoryDrawer, type PublishedStory } from "@/components/topic-pipeline/StoryDrawer";

vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/components/ImageModelSelector", () => ({ ImageModelSelector: () => null }));
vi.mock("@/components/LinkEditor", () => ({ LinkEditor: () => null }));
vi.mock("@/components/reels/ReelExportButton", () => ({ ReelExportButton: () => null }));
vi.mock("@/components/picture-edit/StoryPictureEditor", () => ({ StoryPictureEditor: () => null }));

afterEach(cleanup);
const story: PublishedStory = {
  id: "test-story", title: "A live story", status: "published", is_published: true,
  created_at: "2026-12-09T12:00:00Z", updated_at: "2026-12-09T12:00:00Z", slides: [],
};
function openDrawer(onPin: (hours: number) => Promise<void>, pinnedUntil: string | null = null) {
  const noop = vi.fn();
  return render(<StoryDrawer story={story} open onOpenChange={noop} sourceLabel="Original source"
    illustrationStyle="house" generating={false} animating={false} publishing={false}
    onGenerateIllustration={noop} onAnimate={noop} onDeleteAnimation={noop} onDeleteIllustration={noop}
    onReel={noop} onPublishNow={noop} onUnpublish={noop} onArchive={noop} onDelete={noop}
    onRefresh={noop} onPin={onPin} pinnedUntil={pinnedUntil} />);
}

describe("story drawer pin actions", () => {
  it.each([["1 hour", 1], ["3 hours", 3], ["12 hours", 12]] as const)("pins for %s from the drawer", async (label, hours) => {
    const onPin = vi.fn().mockResolvedValue(undefined);
    openDrawer(onPin);
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${label}$`) }));
    await waitFor(() => expect(onPin).toHaveBeenCalledWith(hours));
  });
  it("changes an existing pin to three hours without unpinning first", async () => {
    const onPin = vi.fn().mockResolvedValue(undefined);
    openDrawer(onPin, new Date(Date.now() + 86_400_000).toISOString());
    fireEvent.click(screen.getByRole("button", { name: /^3 hours$/ }));
    await waitFor(() => expect(onPin).toHaveBeenCalledWith(3));
    expect(onPin).toHaveBeenCalledTimes(1);
  });
  it("still unpins an existing pin", async () => {
    const onPin = vi.fn().mockResolvedValue(undefined);
    openDrawer(onPin, new Date(Date.now() + 86_400_000).toISOString());
    fireEvent.click(screen.getByRole("button", { name: /^Unpin$/ }));
    await waitFor(() => expect(onPin).toHaveBeenCalledWith(0));
  });
});