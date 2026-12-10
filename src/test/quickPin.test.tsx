import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PinButton } from "@/components/topic-pipeline/DeskCard";
import { TooltipProvider } from "@/components/ui/tooltip";

afterEach(cleanup);
function setup(onPin: (hours: number) => Promise<void>, pinned = false) {
  render(<TooltipProvider><PinButton onPin={onPin} pinned={pinned} pinnedUntil={pinned ? new Date(Date.now() + 9 * 3600000).toISOString() : undefined} /></TooltipProvider>);
  fireEvent.click(screen.getByRole("button", { name: pinned ? "Change pin" : "Pin to top" }));
}
describe("quick card pinning", () => {
  it("opening the picker never pins by default", () => {
    const onPin = vi.fn().mockResolvedValue(undefined);
    setup(onPin);
    expect(onPin).not.toHaveBeenCalled();
  });
  it.each([["1 hour", 1], ["3 hours", 3], ["12 hours", 12], ["24 hours", 24], ["2 days", 48], ["7 days", 168]] as const)("chooses %s and closes after saving", async (label, hours) => {
    const onPin = vi.fn().mockResolvedValue(undefined);
    setup(onPin);
    fireEvent.click(screen.getByRole("button", { name: label }));
    await waitFor(() => expect(onPin).toHaveBeenCalledExactlyOnceWith(hours));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
  it("changes an existing pin without first unpinning", async () => {
    const onPin = vi.fn().mockResolvedValue(undefined);
    setup(onPin, true);
    fireEvent.click(screen.getByRole("button", { name: "12 hours" }));
    await waitFor(() => expect(onPin).toHaveBeenCalledExactlyOnceWith(12));
  });
  it("unpins from the same picker", async () => {
    const onPin = vi.fn().mockResolvedValue(undefined);
    setup(onPin, true);
    fireEvent.click(screen.getByRole("button", { name: "Unpin" }));
    await waitFor(() => expect(onPin).toHaveBeenCalledExactlyOnceWith(0));
  });
  it("keeps choices open after a failed save, so the owner can retry", async () => {
    const onPin = vi.fn().mockRejectedValueOnce(new Error("save failed")).mockResolvedValue(undefined);
    setup(onPin);
    fireEvent.click(screen.getByRole("button", { name: "12 hours" }));
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "12 hours" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(onPin).toHaveBeenCalledTimes(2);
  });
});
