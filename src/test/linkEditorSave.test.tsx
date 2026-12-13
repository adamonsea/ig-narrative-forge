import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LinkEditor } from "@/components/LinkEditor";

afterEach(cleanup);

describe("link saving", () => {
  it("stays open after a failure and closes only after a successful retry", async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error("private failure")).mockResolvedValueOnce(undefined);
    const close = vi.fn();
    render(<LinkEditor content="A story" existingLinks={[]} onSaveLinks={save} open onClose={close} />);

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Couldn't save these links.")).toBeVisible();
    expect(close).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledTimes(2);
  });
});
