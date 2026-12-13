import type { ReactNode } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

interface FilterBarProps {
  search: string;
  onSearchChange: (value: string) => void;
  searchLabel?: string | undefined;
  placeholder?: string | undefined;
  /** Other filter controls, such as Source or Status. */
  children?: ReactNode | undefined;
  resultCount?: number | undefined;
  hasFilters?: boolean | undefined;
  onClear?: (() => void) | undefined;
}

/** One quiet row for list search and filters. */
export function FilterBar({
  search,
  onSearchChange,
  searchLabel = "Search list",
  placeholder = "Search",
  children,
  resultCount,
  hasFilters = false,
  onClear,
}: FilterBarProps) {
  const showClear = Boolean(onClear && (search || hasFilters));
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3 sm:flex-row sm:flex-wrap sm:items-center" role="search">
      <div className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input
          type="search"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          aria-label={searchLabel}
          placeholder={placeholder}
          className="h-11 pl-9 text-base"
        />
      </div>
      {children}
      {showClear && <Button type="button" variant="ghost" size="sm" onClick={onClear}>Clear</Button>}
      {resultCount !== undefined && <span className="text-sm text-muted-foreground">{resultCount} shown</span>}
    </div>
  );
}
