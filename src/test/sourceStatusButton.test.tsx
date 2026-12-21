import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { SourceStatusButton } from "@/components/sources/SourceStatusButton";
import type { SourceStatus } from "@/lib/sourceStatus";

afterEach(cleanup);
const states: SourceStatus[] = [
  { key: "checking", label: "Checking", sentence: "Checking this source.", tone: "new" },
  { key: "cant_read", label: "Can't read", sentence: "This site blocks automatic reading.", tone: "failing" },
  { key: "off_topic", label: "Off-topic", sentence: "Finds articles, but none match your feed's topics.", tone: "quiet", items: [{ title: "A filtered headline", url: "https://x.test/a" }] },
  { key: "low_value", label: "Low value", sentence: "Used 15 credits, kept nothing in 30 days.", tone: "quiet" },
  { key: "quiet", label: "Quiet", sentence: "Nothing new since 2 Dec. Checked weekly.", tone: "new" },
];
const actions: Record<string, string[]> = { checking: [], cant_read: ["Try an alternative", "Archive"], off_topic: ["See them", "Adjust topics"], low_value: ["Archive"], quiet: [] };

describe("source status", () => {
  it("renders nothing for a fine source", () => {
    const { container } = render(<SourceStatusButton status={null} name="Fine" />);
    expect(container).toBeEmptyDOMElement();
  });

  it.each(states)("$label: one sentence and at most two actions", (status) => {
    render(<SourceStatusButton status={status} name="Example" onAlternative={vi.fn()} onArchive={vi.fn()} onAdjust={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: `${status.label}: Example` }));
    const box = screen.getByRole("dialog");
    expect(box).toHaveTextContent(status.sentence);
    const names = within(box).queryAllByRole("button", { hidden: true }).map((b) => b.textContent);
    expect(names).toEqual(actions[status.key]);
    expect(names.length).toBeLessThanOrEqual(2);
  });

  it("opens from the keyboard, closes on Escape, and never opens the card behind it", () => {
    const cardOpen = vi.fn();
    const archive = vi.fn();
    render(<div onClick={cardOpen}><SourceStatusButton status={states[3]!} name="Example" onArchive={archive} /></div>);
    const trigger = screen.getByRole("button", { name: "Low value: Example" });
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "Enter" });
    fireEvent.click(trigger);
    expect(screen.getByRole("dialog")).toBeVisible();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("button", { name: "Archive" }));
    expect(archive).toHaveBeenCalledOnce();
    expect(cardOpen).not.toHaveBeenCalled();
  });

  it("lists the filtered articles on See them", () => {
    render(<SourceStatusButton status={states[2]!} name="Example" onAdjust={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Off-topic: Example" }));
    fireEvent.click(screen.getByRole("button", { name: "See them" }));
    expect(screen.getByRole("link", { name: "A filtered headline" })).toHaveAttribute("href", "https://x.test/a");
  });
});
