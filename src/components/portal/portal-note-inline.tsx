"use client";

interface PortalNoteInlineProps {
  notes: Array<{
    id: string;
    content: string;
    createdAt: string;
  }>;
  agencyName?: string;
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

export function PortalNoteInline({ notes, agencyName }: PortalNoteInlineProps) {
  if (!notes || notes.length === 0) return null;

  return (
    <div className="space-y-4 animate-app-fade-in">
      {notes.map((note, index) => (
        <div
          key={note.id}
          className="rounded-2xl border border-white/20 bg-white/80 backdrop-blur-sm p-5 shadow-sm border-l-[3px]"
          style={{
            borderLeftColor: "var(--portal-primary)",
            animationDelay: `${index * 80}ms`,
          }}
        >
          {/* Top row */}
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
              Nachricht von {agencyName || "Ihrer Agentur"}
            </span>
            <span className="text-[11px] text-slate-400">
              {formatRelativeTime(note.createdAt)}
            </span>
          </div>

          {/* Content */}
          <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap mt-3">
            {note.content}
          </p>
        </div>
      ))}
    </div>
  );
}
