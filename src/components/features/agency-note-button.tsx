"use client";

import { StickyNote } from "lucide-react";

interface AgencyNoteButtonProps {
  onClick: () => void;
  noteCount?: number;
}

export function AgencyNoteButton({ onClick, noteCount }: AgencyNoteButtonProps) {
  return (
    <button
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-xl border border-orange-100 bg-orange-50 px-3 py-1.5 text-xs font-medium text-orange-600 transition-all hover:bg-orange-100"
    >
      <StickyNote className="h-3.5 w-3.5" />
      Notiz
      {noteCount !== undefined && noteCount > 0 && (
        <span className="ml-1 flex h-4 w-4 items-center justify-center rounded-full bg-orange-500 text-[10px] text-white">
          {noteCount}
        </span>
      )}
    </button>
  );
}
