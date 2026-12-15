"use client";

/**
 * DemoStrategyView — replaces the Manus-driven StrategyResult for DEMO plan.
 *
 * Shows two states:
 *   1. No structured strategy yet → CTA to generate via BYOK Gemini using
 *      the manual brand data already entered in the Analyse tab.
 *   2. Strategy generated → renders the structured fields (target audience,
 *      pillars, KPIs, budget allocation) in a clean dashboard-style layout.
 */

import { useEffect, useState, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Loader2, Sparkles, Lock, RefreshCw, Target, MessageCircle, BarChart3, Wallet, Calendar, Zap } from "lucide-react";
import { toast } from "sonner";

interface DemoStrategy {
  title: string;
  description: string;
  goal: string;
  targetAudience: {
    primary: string;
    secondary?: string;
    painPoints: string[];
    motivations: string[];
  };
  positioning: string;
  channelStrategy: Array<{ channel: string; rationale: string; budgetShare: number }>;
  creativeStrategy: {
    pillars: Array<{ name: string; description: string; example: string }>;
    formats: string[];
    frequency: string;
  };
  kpis: Array<{ metric: string; target: string; reasoning: string }>;
  contentCalendar: { weeklyCadence: string; themes: string[] };
  budgetAllocation: Array<{ phase: string; share: number; rationale: string }>;
  hooks: string[];
}

interface Props {
  clientId: string;
  onGenerated?: () => void;
}

function parseStrategy(json: string | null | undefined): DemoStrategy | null {
  if (!json) return null;
  try {
    return JSON.parse(json) as DemoStrategy;
  } catch {
    return null;
  }
}

export function DemoStrategyView({ clientId, onGenerated }: Props) {
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [hasManualBrand, setHasManualBrand] = useState(false);
  const [hasTextAiKey, setHasTextAiKey] = useState(false);
  const [strategy, setStrategy] = useState<DemoStrategy | null>(null);

  const refresh = useCallback(async () => {
    try {
      // Parallel fetch — brand data + key status (decide which empty-state to show)
      const [brandRes, keysRes] = await Promise.all([
        fetch(`/api/clients/${clientId}/manual-brand`),
        fetch(`/api/settings/api-keys`),
      ]);
      if (!brandRes.ok) throw new Error("Konnte Markendaten nicht laden");
      const brandData = await brandRes.json();
      setHasManualBrand(!!brandData.hasManualBrand);
      setStrategy(parseStrategy(brandData.structuredStrategy));

      if (keysRes.ok) {
        const keys = (await keysRes.json()) as { credentials: Array<{ provider: string; isActive: boolean }> };
        const hasText = keys.credentials.some(
          (c) => (c.provider === "GEMINI_API" || c.provider === "VERTEX_AI") && c.isActive,
        );
        setHasTextAiKey(hasText);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Fehler");
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const generate = async (confirmed = false) => {
    // First-time generation: no existing strategy to overwrite, run directly.
    // Re-generation: ask for confirmation, since each call burns tokens AND
    // overwrites the current strategy with no undo.
    if (strategy && !confirmed) {
      const ok = confirm(
        "Aktuelle Strategie wird ersetzt — fortfahren? (Kostet ein paar Cents von deinem Gemini-Kontingent.)",
      );
      if (!ok) return;
    }
    setGenerating(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/demo-strategy`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Strategie-Generierung fehlgeschlagen");
        return;
      }
      toast.success("Strategie erstellt");
      await refresh();
      onGenerated?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Netzwerkfehler");
    } finally {
      setGenerating(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
      </div>
    );
  }

  // Empty-state: no manual brand data yet
  if (!hasManualBrand) {
    return (
      <div className="card-premium animate-app-fade-in rounded-2xl">
        <div className="flex min-h-[360px] flex-col items-center justify-center px-6 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 border border-slate-200/60">
            <Lock className="h-5 w-5 text-slate-400" />
          </div>
          <h2 className="mt-6 text-[18px] font-semibold tracking-tight text-slate-900">
            Markendaten zuerst eintragen
          </h2>
          <p className="mt-2 max-w-sm text-[13px] text-slate-500 leading-relaxed">
            Im Demo-Plan basiert die Strategie auf den manuell eingegebenen Markendaten und wird
            mit deinem eigenen Gemini-Key generiert.
          </p>
        </div>
      </div>
    );
  }

  // Empty-state: missing API key
  if (!hasTextAiKey) {
    return (
      <div className="card-premium animate-app-fade-in rounded-2xl">
        <div className="flex min-h-[360px] flex-col items-center justify-center px-6 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100">
            <Lock className="h-5 w-5 text-amber-600" />
          </div>
          <h2 className="mt-6 text-[18px] font-semibold tracking-tight text-slate-900">
            Gemini-Schlüssel fehlt
          </h2>
          <p className="mt-2 max-w-md text-[13px] text-slate-500 leading-relaxed">
            Im Demo-Plan generieren wir die Strategie mit deinem eigenen Gemini-API-Schlüssel.
            Trag ihn einmalig in den Settings ein — danach kannst du hier Strategien erstellen.
          </p>
          <a
            href="/settings?tab=api-keys"
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-[13px] font-medium text-white hover:bg-slate-800"
          >
            Schlüssel in Settings eintragen
            <Sparkles className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    );
  }

  // Empty-state: brand data exists, no strategy generated yet
  if (!strategy) {
    return (
      <div className="card-premium animate-app-fade-in rounded-2xl">
        <div className="flex min-h-[360px] flex-col items-center justify-center px-6 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-500 shadow-sm shadow-indigo-200">
            <Sparkles className="h-5 w-5 text-white" />
          </div>
          <h2 className="mt-6 text-[18px] font-semibold tracking-tight text-slate-900">
            Strategie aus Client Brain generieren
          </h2>
          <p className="mt-2 max-w-md text-[13px] text-slate-500 leading-relaxed">
            Im Demo-Plan ist die Manus-Strategie gesperrt — stattdessen generieren wir die
            Strategie aus deinen manuellen Markendaten mit deinem eigenen Gemini-Key.
            Targeting, Pillars, KPIs, Budget-Allocation und Hooks werden komplett ausgearbeitet.
          </p>
          <Button onClick={() => generate(true)} disabled={generating} className="mt-6 gap-2 rounded-xl">
            {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {generating ? "Generiere …" : "Strategie generieren"}
          </Button>
          <p className="mt-3 text-[11px] text-slate-400">
            Verbraucht ein paar Cents von deinem eigenen Gemini-Kontingent.
          </p>
        </div>
      </div>
    );
  }

  // Rendered strategy
  return (
    <div className="animate-app-fade-in space-y-4">
      {/* Header card */}
      <div className="card-premium rounded-2xl p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-700">
              <Sparkles className="h-3 w-3" />
              Demo-Strategie · generiert mit deinem Gemini-Key
            </div>
            <h1 className="mt-2 text-[20px] font-semibold tracking-tight text-slate-900">{strategy.title}</h1>
            <p className="mt-1.5 text-[13px] text-slate-600 leading-relaxed">{strategy.description}</p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => generate(false)}
            disabled={generating}
            className="gap-1.5 rounded-xl text-slate-400"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${generating ? "animate-spin" : ""}`} />
            Neu generieren
          </Button>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Badge label={`Ziel: ${strategy.goal}`} />
        </div>
      </div>

      {/* Targeting */}
      <Section icon={Target} title="Zielgruppe & Positionierung">
        <p className="text-[13px] text-slate-700 leading-relaxed">{strategy.targetAudience.primary}</p>
        {strategy.targetAudience.secondary && (
          <p className="mt-2 text-[12px] text-slate-500">
            <span className="font-medium">Sekundär:</span> {strategy.targetAudience.secondary}
          </p>
        )}
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          <BulletList title="Pain Points" items={strategy.targetAudience.painPoints} variant="warning" />
          <BulletList title="Motivationen" items={strategy.targetAudience.motivations} variant="positive" />
        </div>
        <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50 p-3 text-[13px] text-slate-700">
          <span className="font-medium">Positionierung:</span> {strategy.positioning}
        </div>
      </Section>

      {/* Creative Strategy */}
      <Section icon={MessageCircle} title="Creative-Strategie">
        <div className="space-y-2">
          {strategy.creativeStrategy.pillars.map((p, i) => (
            <div key={i} className="rounded-xl border border-slate-100 bg-white p-3">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-semibold text-slate-900">{p.name}</span>
              </div>
              <p className="mt-1 text-[12px] text-slate-600">{p.description}</p>
              <p className="mt-2 text-[12px] italic text-indigo-700">→ {p.example}</p>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {strategy.creativeStrategy.formats.map((f, i) => (
            <Badge key={i} label={f} />
          ))}
        </div>
        <p className="mt-3 text-[12px] text-slate-500">
          <span className="font-medium">Frequenz:</span> {strategy.creativeStrategy.frequency}
        </p>
      </Section>

      {/* Channels */}
      <Section icon={Zap} title="Kanal-Mix">
        <div className="space-y-2">
          {strategy.channelStrategy.map((c, i) => (
            <div key={i} className="flex items-start gap-3 rounded-xl border border-slate-100 bg-white p-3">
              <div className="flex h-9 w-12 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-[12px] font-semibold text-indigo-700">
                {c.budgetShare}%
              </div>
              <div className="flex-1">
                <div className="text-[13px] font-medium text-slate-900">{c.channel}</div>
                <p className="mt-0.5 text-[12px] text-slate-600">{c.rationale}</p>
              </div>
            </div>
          ))}
        </div>
      </Section>

      {/* KPIs */}
      <Section icon={BarChart3} title="KPIs">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {strategy.kpis.map((k, i) => (
            <div key={i} className="rounded-xl border border-slate-100 bg-white p-3">
              <div className="flex items-baseline justify-between">
                <span className="text-[12px] font-medium uppercase tracking-wide text-slate-500">{k.metric}</span>
                <span className="text-[15px] font-semibold text-slate-900">{k.target}</span>
              </div>
              <p className="mt-1.5 text-[12px] text-slate-600">{k.reasoning}</p>
            </div>
          ))}
        </div>
      </Section>

      {/* Budget */}
      <Section icon={Wallet} title="Budget-Allokation">
        <div className="space-y-2">
          {strategy.budgetAllocation.map((b, i) => (
            <div key={i} className="rounded-xl border border-slate-100 bg-white p-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-[13px] font-medium text-slate-900">{b.phase}</span>
                <span className="text-[15px] font-semibold text-indigo-700">{b.share}%</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full bg-gradient-to-r from-indigo-500 to-violet-500" style={{ width: `${b.share}%` }} />
              </div>
              <p className="mt-2 text-[12px] text-slate-600">{b.rationale}</p>
            </div>
          ))}
        </div>
      </Section>

      {/* Calendar + Hooks */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Section icon={Calendar} title="Content-Kalender">
          <p className="text-[13px] text-slate-700">{strategy.contentCalendar.weeklyCadence}</p>
          {strategy.contentCalendar.themes.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {strategy.contentCalendar.themes.map((t, i) => (
                <Badge key={i} label={t} />
              ))}
            </div>
          )}
        </Section>
        <Section icon={Sparkles} title="Hook-Ideen">
          <ul className="space-y-2">
            {strategy.hooks.map((h, i) => (
              <li key={i} className="flex gap-2 rounded-lg bg-slate-50 px-3 py-2 text-[12px] text-slate-700">
                <span className="font-semibold text-indigo-600">#{i + 1}</span>
                <span className="flex-1">{h}</span>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </div>
  );
}

function Section({
  icon: Icon,
  title,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="card-premium rounded-2xl p-5">
      <div className="mb-3 flex items-center gap-2">
        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100">
          <Icon className="h-3.5 w-3.5 text-slate-600" />
        </div>
        <h3 className="text-[14px] font-semibold tracking-tight text-slate-900">{title}</h3>
      </div>
      {children}
    </div>
  );
}

function Badge({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
      {label}
    </span>
  );
}

function BulletList({
  title,
  items,
  variant,
}: {
  title: string;
  items: string[];
  variant: "warning" | "positive";
}) {
  const colors =
    variant === "warning"
      ? "border-amber-100 bg-amber-50 text-amber-900"
      : "border-emerald-100 bg-emerald-50 text-emerald-900";
  return (
    <div className={`rounded-xl border ${colors} p-3`}>
      <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide opacity-70">{title}</div>
      <ul className="space-y-1">
        {items.map((it, i) => (
          <li key={i} className="text-[12px] leading-snug">
            • {it}
          </li>
        ))}
      </ul>
    </div>
  );
}
