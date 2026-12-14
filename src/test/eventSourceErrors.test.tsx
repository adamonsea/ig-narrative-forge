import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { EventSourcePanel, type EventSourceCardData } from "@/components/events/EventSources";
import { TooltipProvider } from "@/components/ui/tooltip";

afterEach(cleanup);

const source: EventSourceCardData = {
  id: "source-one",
  url: "https://example.com/events",
  name: "Example events",
  kind: "whats_on_page",
  auto_publish: false,
  is_active: true,
  last_checked_at: null,
  last_error: "HTTP 404 at secret-internal-path",
  consecutive_empty_checks: 1,
  upcoming: 0,
  dots: [0, 0, 0, 0, 0, 0, 0],
  verdict: { health: "failing", label: "Needs review", reason: "This page couldn't be found. The link may have changed." },
};

describe("event source problem presentation", () => {
  it("translates stored technical errors and scopes Autopilot to the source", () => {
    const deck = {
      busy: null,
      saved: null,
      checkResult: null,
      deckError: null,
      setAutoPublish: vi.fn(),
      saveEdit: vi.fn(),
      gather: vi.fn(),
      archive: vi.fn(),
      restore: vi.fn(),
      remove: vi.fn(),
      reload: vi.fn(),
    };
    render(<TooltipProvider><EventSourcePanel source={source} deck={deck as never} onClose={vi.fn()} /></TooltipProvider>);

    expect(screen.getByText("This page couldn't be found. The link may have changed.")).toBeVisible();
    expect(screen.queryByText(/secret-internal-path/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open page" })).toHaveAttribute("href", source.url);
    expect(screen.getByText("Source Autopilot")).toBeVisible();
  });
});
