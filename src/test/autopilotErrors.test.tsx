import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AutopilotBasics } from "@/components/settings/AutopilotBasics";

const db = vi.hoisted(() => ({ updateEq: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => ({
      select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: table === "topics"
        ? { drip_feed_enabled: false }
        : { automation_mode: "manual", auto_illustrate_in_holiday: true, scrape_frequency_hours: 12 },
      error: null }) }) }),
      update: () => ({ eq: db.updateEq }),
    }),
  },
}));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("Autopilot save failures", () => {
  it("hides service details and retries the intended switch", async () => {
    db.updateEq.mockResolvedValue({ error: null });
    db.updateEq.mockResolvedValueOnce({ error: { message: "private database detail" } });
    render(<AutopilotBasics topicId="feed-one" />);

    const toggle = await screen.findByRole("switch", { name: "Autopilot" });
    fireEvent.click(toggle);
    expect(await screen.findByText("Couldn't save your changes.")).toBeVisible();
    expect(screen.queryByText(/private database detail/)).not.toBeInTheDocument();
    expect(toggle).not.toBeChecked();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(toggle).toBeChecked());
    expect(screen.queryByText("Couldn't save your changes.")).not.toBeInTheDocument();
  });
});
