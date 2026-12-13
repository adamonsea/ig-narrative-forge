import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, type WorkspaceTableFeatures } from "@/components/ui/data-table";
import { FilterBar } from "@/components/ui/filter-bar";

interface Row { title: string; reads: number }
const columns: ColumnDef<WorkspaceTableFeatures, Row>[] = [
  { accessorKey: "title", header: "Story" },
  { accessorKey: "reads", header: "Reads" },
];

afterEach(cleanup);

describe("workspace list patterns", () => {
  it("sorts rows from the keyboard-accessible column button", async () => {
    render(<DataTable caption="Stories" columns={columns} data={[{ title: "Beta", reads: 10 }, { title: "Alpha", reads: 2 }]} />);
    fireEvent.click(screen.getByRole("button", { name: "Reads Sort" }));
    fireEvent.click(screen.getByRole("button", { name: "Reads Sort" }));
    await waitFor(() => expect(screen.getAllByRole("row")[1]).toHaveTextContent("Alpha"));
    expect(screen.getByRole("columnheader", { name: "Reads Sort" })).toHaveAttribute("aria-sort", "ascending");
  });

  it("shows the real empty state instead of blank rows", () => {
    render(<DataTable caption="Stories" columns={columns} data={[]} emptyMessage="No stories." />);
    expect(screen.getByText("No stories.")).toBeVisible();
    expect(screen.getAllByRole("row")).toHaveLength(2);
  });

  it("reports search changes and clears other active filters", () => {
    const change = vi.fn();
    const clear = vi.fn();
    render(<FilterBar search="" onSearchChange={change} hasFilters onClear={clear} />);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search list" }), { target: { value: "pier" } });
    expect(change).toHaveBeenCalledWith("pier");
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(clear).toHaveBeenCalledTimes(1);
  });
});
