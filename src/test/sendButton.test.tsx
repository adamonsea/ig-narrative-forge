import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SendButton } from "@/components/topic-pipeline/DeskCard";

const dests = [{ id: "a", kind: "slack" as const, label: "#curatr-test · Acme" }, { id: "b", kind: "slack" as const, label: "#clients · Acme" }];
const show = (p: Partial<React.ComponentProps<typeof SendButton>> = {}) =>
  render(<TooltipProvider><SendButton destinations={dests} sent={[]} onSend={async () => {}} {...p} /></TooltipProvider>);

describe("Send on a published Desk story", () => {
  it("isn't shown when the feed has nowhere to send to", () => {
    show({ destinations: [] });
    expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
  });

  it("lists the feed's channels, sends to the one chosen, and ticks one the story has already gone to", async () => {
    const onSend = vi.fn(async () => {});
    show({ onSend, sent: [{ storyId: "s", destinationId: "b", label: "#clients", at: new Date().toISOString() }] });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const gone = await screen.findByRole("button", { name: /#clients · Acme/ });
    expect(gone).toBeDisabled();
    expect(gone.textContent).toMatch(/Already sent \d\d:\d\d/);
    fireEvent.click(screen.getByRole("button", { name: "#curatr-test · Acme" }));
    expect(onSend).toHaveBeenCalledExactlyOnceWith("a");
  });

  it("says plainly when a send is refused", async () => {
    show({ onSend: async () => { throw new Error("Already sent 14:02"); } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    fireEvent.click(await screen.findByRole("button", { name: "#curatr-test · Acme" }));
    expect(await screen.findByText("Already sent 14:02")).toBeTruthy();
  });

  it("says a send is waiting for the picture, and doesn't offer it again", async () => {
    const onSend = vi.fn(async () => {});
    show({ onSend, waiting: ["a"] });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const held = await screen.findByRole("button", { name: /#curatr-test · Acme/ });
    expect(held).toBeDisabled();
    expect(held.textContent).toContain("Sending when the picture is ready");
    fireEvent.click(held);
    expect(onSend).not.toHaveBeenCalled();
  });
});
