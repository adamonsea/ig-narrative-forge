import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import {
  columnVisibilityFeature,
  createSortedRowModel,
  flexRender,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_text,
  tableFeatures,
  useTable,
  type ColumnDef,
  type RowData,
} from "@tanstack/react-table";
import { Skeleton } from "@/components/ui/skeleton";

const workspaceTableFeatures = tableFeatures({
  columnVisibilityFeature,
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric, text: sortFn_text },
});
export type WorkspaceTableFeatures = typeof workspaceTableFeatures;

interface DataTableProps<TData extends RowData> {
  columns: ColumnDef<WorkspaceTableFeatures, TData>[];
  data: TData[];
  /** Names the list for screen readers. */
  caption: string;
  loading?: boolean | undefined;
  emptyMessage?: string | undefined;
}

/** Quiet workspace table: headless sorting, semantic rows, loading and empty states. */
export function DataTable<TData extends RowData>({
  columns,
  data,
  caption,
  loading = false,
  emptyMessage = "Nothing to show.",
}: DataTableProps<TData>) {
  const table = useTable({ features: workspaceTableFeatures, columns, data });
  const columnCount = table.getAllLeafColumns().length;

  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full min-w-max border-collapse text-left text-base">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-muted/50 text-sm text-muted-foreground">
          {table.getHeaderGroups().map((headerGroup) => (
            <tr key={headerGroup.id}>
              {headerGroup.headers.map((header) => {
                const sorted = header.column.getIsSorted();
                const content = header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext());
                return (
                  <th
                    key={header.id}
                    scope="col"
                    aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : "none"}
                    className="px-4 py-0 font-medium"
                  >
                    {header.column.getCanSort() ? (
                      <button
                        type="button"
                        onClick={header.column.getToggleSortingHandler()}
                        className="inline-flex min-h-11 items-center gap-2 rounded hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {content}
                        {sorted === "asc" ? <ArrowUp className="h-4 w-4" aria-hidden="true" /> : sorted === "desc" ? <ArrowDown className="h-4 w-4" aria-hidden="true" /> : <ArrowUpDown className="h-4 w-4" aria-hidden="true" />}
                        <span className="sr-only">Sort</span>
                      </button>
                    ) : <div className="flex min-h-11 items-center">{content}</div>}
                  </th>
                );
              })}
            </tr>
          ))}
        </thead>
        <tbody className="divide-y divide-border">
          {loading ? Array.from({ length: 3 }, (_, row) => (
            <tr key={`loading-${row}`} aria-label="Loading rows">
              {Array.from({ length: columnCount }, (_, column) => (
                <td key={`loading-${row}-${column}`} className="px-4 py-3"><Skeleton className="h-5 w-24" /></td>
              ))}
            </tr>
          )) : table.getRowModel().rows.length === 0 ? (
            <tr><td colSpan={columnCount} className="px-4 py-8 text-center text-muted-foreground">{emptyMessage}</td></tr>
          ) : table.getRowModel().rows.map((row) => (
            <tr key={row.id} className="hover:bg-muted/30">
              {row.getVisibleCells().map((cell) => (
                <td key={cell.id} className="px-4 py-3 align-top">
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
