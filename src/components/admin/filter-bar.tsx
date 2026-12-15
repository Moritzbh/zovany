"use client";

import type { ReactNode } from "react";
import { Search } from "lucide-react";

interface FilterBarProps {
  children: ReactNode;
  onSearch?: (query: string) => void;
  searchPlaceholder?: string;
}

export function FilterBar({
  children,
  onSearch,
  searchPlaceholder = "Suchen...",
}: FilterBarProps) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200/60 bg-white p-4">
      {/* Search input */}
      {onSearch && (
        <div className="relative min-w-[220px]">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder={searchPlaceholder}
            onChange={(e) => onSearch(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-slate-50/50 py-2 pl-9 pr-3 text-[13px] text-slate-700 placeholder:text-slate-400 focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-100"
          />
        </div>
      )}

      {/* Filter dropdowns / children */}
      <div className="ml-auto flex items-center gap-2">{children}</div>
    </div>
  );
}
