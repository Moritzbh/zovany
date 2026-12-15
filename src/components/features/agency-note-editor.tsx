"use client";

import { useState, useEffect } from "react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sparkles, Eye, EyeOff, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { getTemplatesForContext } from "@/config/note-templates";
import type { NoteContext } from "@/config/note-templates";

interface AgencyNoteEditorProps {
  clientId: string;
  context: NoteContext;
  targetId?: string;
  existingNote?: { id: string; content: string; isVisibleToClient: boolean };
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}

const CONTEXT_LABELS: Record<NoteContext, string> = {
  ANALYSIS: "Analyse",
  STRATEGY: "Strategie",
  CREATIVES: "Creatives",
  REPORTING: "Reporting",
};

export function AgencyNoteEditor({
  clientId,
  context,
  targetId,
  existingNote,
  open,
  onOpenChange,
  onSaved,
}: AgencyNoteEditorProps) {
  const [content, setContent] = useState("");
  const [isVisibleToClient, setIsVisibleToClient] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<string>("");
  const [isSaving, setIsSaving] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);

  const templates = getTemplatesForContext(context);

  useEffect(() => {
    if (existingNote) {
      setContent(existingNote.content);
      setIsVisibleToClient(existingNote.isVisibleToClient);
    } else {
      setContent("");
      setIsVisibleToClient(false);
      setSelectedTemplate("");
    }
  }, [existingNote, open]);

  const handleAiDraft = async () => {
    setIsGenerating(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/notes/ai-draft`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ context, templateKey: selectedTemplate }),
      });
      if (!res.ok) throw new Error("AI-Entwurf fehlgeschlagen");
      const data = await res.json();
      setContent(data.content ?? data.draft ?? "");
    } catch {
      toast.error("KI-Entwurf konnte nicht generiert werden");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSave = async () => {
    if (!content.trim()) return;
    setIsSaving(true);
    try {
      const isEdit = !!existingNote;
      const res = await fetch(`/api/clients/${clientId}/notes`, {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(isEdit && { id: existingNote.id }),
          content: content.trim(),
          context,
          targetId,
          isVisibleToClient,
        }),
      });
      if (!res.ok) throw new Error("Speichern fehlgeschlagen");
      toast.success("Notiz gespeichert");
      onSaved();
      onOpenChange(false);
    } catch {
      toast.error("Notiz konnte nicht gespeichert werden");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-lg p-0 overflow-hidden"
        showCloseButton={false}
      >
        {/* Top gradient bar */}
        <div className="bg-gradient-to-r from-orange-400 via-orange-500 to-orange-600 h-[3px]" />

        {/* Content area */}
        <div className="p-6">
          {/* Header */}
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-3">
              <h3 className="text-base font-semibold tracking-tight">Notiz</h3>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-500">
                {CONTEXT_LABELS[context]}
              </span>
            </div>
            <button
              onClick={() => onOpenChange(false)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Template dropdown */}
          {templates.length > 0 && (
            <div className="mb-4">
              <label className="mb-1.5 block text-xs font-medium text-slate-500">
                Vorlage (optional)
              </label>
              <Select
                value={selectedTemplate}
                onValueChange={(v) => setSelectedTemplate(v ?? "")}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Vorlage auswählen..." />
                </SelectTrigger>
                <SelectContent>
                  {templates.map((t) => (
                    <SelectItem key={t.key} value={t.key}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Textarea */}
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Notiz schreiben..."
            className="min-h-[200px] w-full rounded-xl border border-slate-200 bg-slate-50/30 px-4 py-3 text-sm focus:border-orange-300 focus:ring-2 focus:ring-orange-100 resize-none outline-none"
          />

          {/* Below textarea row */}
          <div className="mt-3 flex items-center justify-between">
            {/* AI draft button */}
            <button
              onClick={handleAiDraft}
              disabled={isGenerating}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-600 hover:bg-indigo-100 disabled:opacity-50"
            >
              {isGenerating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              KI-Entwurf
            </button>

            {/* Visibility toggle */}
            <button
              onClick={() => setIsVisibleToClient((v) => !v)}
              className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-slate-500 hover:bg-slate-50"
            >
              {isVisibleToClient ? (
                <Eye className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <EyeOff className="h-3.5 w-3.5 text-slate-400" />
              )}
              <span className={isVisibleToClient ? "text-emerald-600" : ""}>
                Für Kunde sichtbar
              </span>
            </button>
          </div>

          {/* Footer */}
          <div className="mt-6 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Abbrechen
            </Button>
            <button
              onClick={handleSave}
              disabled={isSaving || !content.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-orange-600 px-5 py-2 text-sm font-medium text-white hover:from-orange-600 hover:to-orange-700 disabled:opacity-50"
            >
              {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Speichern
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
