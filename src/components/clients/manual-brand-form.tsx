"use client";

/**
 * Manual Brand Entry Form (Demo plan)
 *
 * Replaces the Phase-1 (Manus) analysis for Demo users. Writes into
 * Styleguide + Strategy so the rest of the workflow (creative generation,
 * brain chat, campaign launch) has the same data shape it expects from a
 * real analysis.
 *
 * Field set is intentionally lean — covers the actually load-bearing inputs:
 *   - tone of voice
 *   - brand values + positioning
 *   - target audience description
 *   - campaign goal + key messages
 */

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Loader2, Save } from "lucide-react";
import { DocumentUploader } from "@/components/clients/document-uploader";

interface Props {
  clientId: string;
  onSaved?: () => void;
}

interface FormState {
  brandStory: string;
  toneOfVoice: string;
  brandValues: string; // comma-separated in UI, split server-side via array post
  positioning: string;
  targetAudience: string;
  campaignGoal: string;
  keyMessages: string;
  budget: string;
}

const EMPTY: FormState = {
  brandStory: "",
  toneOfVoice: "Professionell und einladend",
  brandValues: "",
  positioning: "",
  targetAudience: "",
  campaignGoal: "Brand Awareness",
  keyMessages: "",
  budget: "",
};

const GOALS = [
  "Brand Awareness",
  "Reichweite",
  "Lead Generation",
  "Verkäufe",
  "Engagement",
  "Traffic",
  "App-Installationen",
];

export function ManualBrandForm({ clientId, onSaved }: Props) {
  const [form, setForm] = useState<FormState>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [hasExistingData, setHasExistingData] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [serverSavedAt, setServerSavedAt] = useState<Date | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/clients/${clientId}/manual-brand`);
        if (!res.ok) throw new Error("Konnte Daten nicht laden");
        const data = await res.json();
        if (cancelled) return;
        const filledFromServer =
          !!(data.brandStory || data.positioning || data.targetAudience || data.keyMessages) ||
          (Array.isArray(data.brandValues) && data.brandValues.length > 0);
        setHasExistingData(filledFromServer);
        if (data.strategyCreatedAt) {
          setServerSavedAt(new Date(data.strategyCreatedAt));
        }
        setForm({
          brandStory: data.brandStory ?? "",
          toneOfVoice: data.toneOfVoice || "Professionell und einladend",
          brandValues: Array.isArray(data.brandValues) ? data.brandValues.join(", ") : "",
          positioning: data.positioning ?? "",
          targetAudience: data.targetAudience ?? "",
          campaignGoal: data.campaignGoal || "Brand Awareness",
          keyMessages: data.keyMessages ?? "",
          budget: data.budget != null ? String(data.budget) : "",
        });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Fehler beim Laden");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [clientId]);

  const save = async () => {
    // Required-field guard — without these, the Demo strategy generator
    // hallucinates without grounding. Better to surface the requirement
    // here than have Gemini invent a fake persona.
    if (!form.targetAudience.trim()) {
      toast.error("Bitte trag mindestens die Zielgruppe ein — sonst kann die KI keine fundierte Strategie erstellen.");
      return;
    }
    if (!form.positioning.trim()) {
      toast.error("Bitte trag die Positionierung / USP ein — was unterscheidet den Kunden vom Markt?");
      return;
    }

    setSaving(true);
    try {
      const brandValues = form.brandValues
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean);
      const budgetNum = form.budget ? Number.parseFloat(form.budget) : undefined;

      const res = await fetch(`/api/clients/${clientId}/manual-brand`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          brandStory: form.brandStory.trim() || undefined,
          toneOfVoice: form.toneOfVoice.trim(),
          brandValues,
          positioning: form.positioning.trim() || undefined,
          targetAudience: form.targetAudience.trim() || undefined,
          campaignGoal: form.campaignGoal,
          keyMessages: form.keyMessages.trim() || undefined,
          budget: budgetNum,
        }),
      });
      if (!res.ok) throw new Error(`Speichern fehlgeschlagen (${res.status})`);
      toast.success("Markendaten gespeichert");
      setLastSavedAt(new Date());
      setHasExistingData(true);
      onSaved?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Fehler");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <div className="flex items-start justify-between gap-3">
          <p className="font-semibold">Demo-Modus: Markendaten manuell eintragen</p>
          {(hasExistingData || lastSavedAt) && (
            <span className="text-xs font-medium text-amber-700 whitespace-nowrap">
              {lastSavedAt
                ? "Zuletzt gespeichert: gerade eben"
                : serverSavedAt
                  ? `Zuletzt gespeichert: ${formatRelative(serverSavedAt)}`
                  : "Bereits gespeichert"}
            </span>
          )}
        </div>
        <p className="mt-1 text-amber-800">
          Da die KI-Analyse im Demo-Plan gesperrt ist, gibst du die wichtigsten Daten hier manuell
          ein. Sie fließen ins Client Brain und in die Creative-Generierung ein — genauso wie nach
          einer echten Analyse.
          {hasExistingData && !lastSavedAt && " Felder sind bereits aus deiner letzten Eingabe vorbefüllt — du kannst sie hier weiter pflegen."}
        </p>
      </div>

      <Section title="Marke" subtitle="Wer ist der Kunde, wofür steht er?">
        <Field label="Marken-Geschichte (optional)">
          <Textarea
            value={form.brandStory}
            onChange={(e) => setForm({ ...form, brandStory: e.target.value })}
            rows={3}
            placeholder="2 Sätze: Was macht der Kunde, wie ist er entstanden?"
          />
        </Field>
        <Field label="Tonalität">
          <Input
            value={form.toneOfVoice}
            onChange={(e) => setForm({ ...form, toneOfVoice: e.target.value })}
            placeholder="z. B. Professionell, freundlich, jung, mutig"
          />
        </Field>
        <Field label="Markenwerte (Komma-getrennt)">
          <Input
            value={form.brandValues}
            onChange={(e) => setForm({ ...form, brandValues: e.target.value })}
            placeholder="Qualität, Nachhaltigkeit, Innovation"
          />
        </Field>
        <Field label="Positionierung / USP *">
          <Textarea
            value={form.positioning}
            onChange={(e) => setForm({ ...form, positioning: e.target.value })}
            rows={3}
            placeholder="Was macht den Kunden einzigartig? (1-2 Sätze)"
          />
        </Field>
      </Section>

      <Section title="Zielgruppe" subtitle="Wen sprichst du an?">
        <Field label="Zielgruppen-Beschreibung *">
          <Textarea
            value={form.targetAudience}
            onChange={(e) => setForm({ ...form, targetAudience: e.target.value })}
            rows={4}
            placeholder="Demografie, Pain Points, Motivation. z. B. Frauen 30-45, gestresste Mütter, suchen nach…"
          />
        </Field>
      </Section>

      <Section title="Kampagne" subtitle="Was ist das Ziel?">
        <Field label="Kampagnen-Ziel">
          <Select
            value={form.campaignGoal}
            onValueChange={(v) => setForm({ ...form, campaignGoal: v ?? "Brand Awareness" })}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {GOALS.map((g) => (
                <SelectItem key={g} value={g}>
                  {g}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Kern-Botschaften / Hooks">
          <Textarea
            value={form.keyMessages}
            onChange={(e) => setForm({ ...form, keyMessages: e.target.value })}
            rows={3}
            placeholder="Welche Botschaften sollen in den Ads vorkommen?"
          />
        </Field>
        <Field label="Monats-Budget in € (optional)">
          <Input
            type="number"
            min="0"
            value={form.budget}
            onChange={(e) => setForm({ ...form, budget: e.target.value })}
            placeholder="z. B. 1500"
          />
        </Field>
      </Section>

      <Section title="Kontextdokumente" subtitle="Optional — füttere das Client-Brain mit allem was du schon hast">
        <DocumentUploader clientId={clientId} />
      </Section>

      <div className="flex justify-end">
        <Button onClick={save} disabled={saving}>
          {saving ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Speichere …
            </>
          ) : (
            <>
              <Save className="mr-2 h-4 w-4" />
              Speichern
            </>
          )}
        </Button>
      </div>
    </div>
  );
}

function Section({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        <p className="text-xs text-slate-500">{subtitle}</p>
      </div>
      <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">{children}</div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-medium text-slate-700">{label}</Label>
      {children}
    </div>
  );
}

function formatRelative(date: Date): string {
  const ms = Date.now() - date.getTime();
  const min = Math.round(ms / 60000);
  if (min < 1) return "gerade eben";
  if (min < 60) return `vor ${min} ${min === 1 ? "Minute" : "Minuten"}`;
  const hours = Math.round(min / 60);
  if (hours < 24) return `vor ${hours} ${hours === 1 ? "Stunde" : "Stunden"}`;
  const days = Math.round(hours / 24);
  if (days < 7) return `vor ${days} ${days === 1 ? "Tag" : "Tagen"}`;
  return date.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
}
