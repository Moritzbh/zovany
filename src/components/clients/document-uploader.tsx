"use client";

/**
 * DocumentUploader — Multi-Upload-Komponente für Kunden-Kontextdokumente.
 *
 * Akzeptiert PDF / DOCX / TXT / Markdown.
 * Extrahiert Text serverseitig, hängt ihn ans Client-Brain (Client.documents)
 * und triggert die Document-Compression-Pipeline.
 *
 * Designed for embedding in:
 *   - Demo Manual-Brand-Form (Phase 1)
 *   - Standard Onboarding-Wizard (Phase 2)
 *   - Settings → Dokumente (Phase 2, Nachladen)
 */

import { useEffect, useRef, useState, useCallback } from "react";
import { toast } from "sonner";
import { Loader2, Upload, FileText, X, CheckCircle2, AlertCircle } from "lucide-react";

interface DocumentSummary {
  name: string;
  mimeType: string;
  size: number;
  hasText: boolean;
  uploadedAt: string;
}

interface Props {
  clientId: string;
  /** Optional callback after successful upload, e.g. to refresh parent state */
  onUpdated?: (count: number) => void;
}

const ACCEPT = ".pdf,.docx,.txt,.md,.markdown,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown";

const MIME_LABELS: Record<string, string> = {
  "application/pdf": "PDF",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "DOCX",
  "text/plain": "TXT",
  "text/markdown": "MD",
};

function humanSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function DocumentUploader({ clientId, onUpdated }: Props) {
  const [docs, setDocs] = useState<DocumentSummary[]>([]);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Load existing docs
  useEffect(() => {
    fetch(`/api/clients/${clientId}/documents`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.documents) setDocs(d.documents); })
      .catch(() => { /* non-fatal */ });
  }, [clientId]);

  const handleFiles = useCallback(async (files: FileList | File[]) => {
    const arr = Array.from(files);
    if (arr.length === 0) return;

    setUploading(true);
    const fd = new FormData();
    for (const f of arr) fd.append("files", f);

    try {
      const res = await fetch(`/api/clients/${clientId}/documents`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json();

      if (!res.ok) {
        toast.error(data?.error || "Upload fehlgeschlagen");
        if (Array.isArray(data?.skipped) && data.skipped.length > 0) {
          for (const s of data.skipped.slice(0, 3)) {
            toast.error(`${s.name}: ${s.reason}`);
          }
        }
        return;
      }

      setDocs(data.documents || []);
      onUpdated?.(data.documents?.length || 0);
      toast.success(`${data.added} Dokument(e) ergänzt — Client-Brain wird im Hintergrund neu komprimiert.`);
      if (Array.isArray(data.skipped) && data.skipped.length > 0) {
        for (const s of data.skipped.slice(0, 3)) toast.warning(`${s.name}: ${s.reason}`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload-Fehler");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }, [clientId, onUpdated]);

  const removeDoc = useCallback(async (name: string) => {
    if (!confirm(`"${name}" wirklich entfernen?`)) return;
    try {
      const res = await fetch(`/api/clients/${clientId}/documents?name=${encodeURIComponent(name)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Löschen fehlgeschlagen");
      setDocs((prev) => prev.filter((d) => d.name !== name));
      toast.success("Dokument entfernt — Client-Brain aktualisiert sich.");
      onUpdated?.(docs.length - 1);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Löschen-Fehler");
    }
  }, [clientId, onUpdated, docs.length]);

  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-blue-100 bg-blue-50/40 p-3 text-xs text-blue-900">
        💡 <span className="font-medium">Je mehr Input über den Kunden, desto schlauer das Client-Brain.</span>
        {" "}Lade alles hoch was du schon hast: Zielgruppen-Analyse, Branding-Doku, alte Briefings, Sales-Decks, Customer-Personas.
        Wir extrahieren den Text, komprimieren ihn semantisch und füttern ihn in jeden AI-Call zu diesem Kunden.
      </div>

      {/* Drop zone */}
      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            handleFiles(e.dataTransfer.files);
          }
        }}
        onClick={() => inputRef.current?.click()}
        className={`rounded-lg border-2 border-dashed p-6 text-center cursor-pointer transition-colors ${
          dragOver ? "border-blue-400 bg-blue-50" : "border-slate-200 hover:border-slate-300 bg-white"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          multiple
          className="hidden"
          onChange={(e) => { if (e.target.files) handleFiles(e.target.files); }}
        />
        {uploading ? (
          <div className="flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Verarbeite Dokumente …
          </div>
        ) : (
          <>
            <Upload className="mx-auto h-6 w-6 text-slate-400" />
            <p className="mt-2 text-sm font-medium text-slate-700">
              Dateien hier ablegen oder klicken
            </p>
            <p className="mt-1 text-xs text-slate-500">
              PDF, DOCX, TXT, Markdown · max. 15 MB pro Datei · unbegrenzt viele Dateien
            </p>
          </>
        )}
      </div>

      {/* Document list */}
      {docs.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Hochgeladen ({docs.length})
          </p>
          {docs.map((d) => (
            <div
              key={d.name}
              className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2"
            >
              <FileText className="h-4 w-4 flex-shrink-0 text-slate-400" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="truncate text-sm font-medium text-slate-800">{d.name}</span>
                  <span className="text-[10px] font-mono text-slate-400">
                    {MIME_LABELS[d.mimeType] || d.mimeType.split("/")[1]?.toUpperCase()} · {humanSize(d.size)}
                  </span>
                </div>
                <div className="flex items-center gap-1 text-[11px] mt-0.5">
                  {d.hasText ? (
                    <>
                      <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                      <span className="text-emerald-700">Text extrahiert · im Brain integriert</span>
                    </>
                  ) : (
                    <>
                      <AlertCircle className="h-3 w-3 text-amber-500" />
                      <span className="text-amber-700">Kein Text extrahierbar</span>
                    </>
                  )}
                </div>
              </div>
              <button
                onClick={() => removeDoc(d.name)}
                className="rounded p-1 text-slate-400 hover:text-red-500 hover:bg-red-50 transition-colors"
                title="Entfernen"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
