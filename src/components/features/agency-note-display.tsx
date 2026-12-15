"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import { AgencyNoteEditor } from "@/components/features/agency-note-editor";
import type { NoteContext } from "@/config/note-templates";

interface AgencyNoteDisplayProps {
  notes: Array<{
    id: string;
    content: string;
    context: string;
    isVisibleToClient: boolean;
    aiGenerated: boolean;
    createdAt: string;
  }>;
  clientId: string;
  context: NoteContext;
  onNoteUpdated: () => void;
}

function formatRelativeTime(dateString: string): string {
  const now = new Date();
  const date = new Date(dateString);
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMin < 1) return "gerade eben";
  if (diffMin < 60) return `vor ${diffMin} Min.`;
  if (diffHours < 24) return `vor ${diffHours} Stunde${diffHours > 1 ? "n" : ""}`;
  if (diffDays < 7) return `vor ${diffDays} Tag${diffDays > 1 ? "en" : ""}`;
  return date.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
}

export function AgencyNoteDisplay({
  notes,
  clientId,
  context,
  onNoteUpdated,
}: AgencyNoteDisplayProps) {
  const [editingNote, setEditingNote] = useState<{
    id: string;
    content: string;
    isVisibleToClient: boolean;
  } | null>(null);

  if (!notes || notes.length === 0) return null;

  return (
    <>
      <div className="space-y-3">
        {notes.map((note) => (
          <div
            key={note.id}
            className="rounded-2xl border border-slate-100 bg-white p-4 animate-app-fade-in"
          >
            {/* Top row */}
            <div className="flex items-center justify-between">
              {/* Badges */}
              <div className="flex items-center gap-3">
                {note.isVisibleToClient && (
                  <span className="inline-flex items-center gap-1 text-xs text-emerald-600">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    Sichtbar für Kunde
                  </span>
                )}
                {note.aiGenerated && (
                  <span className="inline-flex items-center gap-1 text-xs text-indigo-600">
                    <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
                    KI-generiert
                  </span>
                )}
              </div>

              {/* Timestamp + edit */}
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-400">
                  {formatRelativeTime(note.createdAt)}
                </span>
                <button
                  onClick={() =>
                    setEditingNote({
                      id: note.id,
                      content: note.content,
                      isVisibleToClient: note.isVisibleToClient,
                    })
                  }
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-50 hover:text-slate-600"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Content */}
            <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap mt-2">
              {note.content}
            </p>
          </div>
        ))}
      </div>

      {/* Edit dialog */}
      {editingNote && (
        <AgencyNoteEditor
          clientId={clientId}
          context={context}
          existingNote={editingNote}
          open={!!editingNote}
          onOpenChange={(open) => {
            if (!open) setEditingNote(null);
          }}
          onSaved={() => {
            setEditingNote(null);
            onNoteUpdated();
          }}
        />
      )}
    </>
  );
}
