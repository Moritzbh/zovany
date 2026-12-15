"use client";

import { Brain, Eye, FlaskConical, LayoutGrid, Lightbulb, ListChecks, MessageSquareHeart, Plus, Sparkles, Upload, Users, ShieldCheck } from "lucide-react";

/** Shared dashboard chrome that mimics the real Sidebar + Header */
export function DashboardChrome({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-[760px] overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/50">
      {/* Sidebar (dark, mimics real layout) */}
      <aside className="flex w-[240px] flex-col bg-slate-950 px-4 py-5 text-slate-300">
        <div className="mb-6 px-2 text-[15px] font-semibold tracking-tight text-white">
          Zovany
        </div>
        <nav className="flex flex-col gap-1 text-[13px] font-medium">
          <SidebarItem icon={<DotIcon />} label="Dashboard" active />
          <SidebarItem icon={<Users className="size-4" />} label="Kunden" tour="sidebar-clients" />
          <SidebarItem icon={<Brain className="size-4" />} label="Brain" />
          <SidebarItem icon={<DotIcon />} label="Kampagnen" />
          <SidebarItem icon={<DotIcon />} label="Auswertung" />
        </nav>
        <div className="mt-auto rounded-xl border border-white/10 bg-white/5 p-3 text-[11px] text-slate-400">
          <div className="font-medium text-slate-200">DEMO Plan</div>
          <div className="mt-0.5">12.000 / 50.000 Credits</div>
        </div>
      </aside>

      {/* Main */}
      <div className="flex flex-1 flex-col">
        {/* Header */}
        <header className="flex items-center justify-between border-b border-slate-100 bg-white px-6 py-3">
          <div className="text-[14px] font-semibold text-slate-900">Mock-Dashboard</div>
          <div className="flex items-center gap-3">
            <button className="text-[12px] text-slate-500" data-tour="header-feedback">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5">
                <MessageSquareHeart className="size-3.5" /> Feedback
              </span>
            </button>
            <div className="size-8 rounded-full bg-slate-200" />
          </div>
        </header>

        {/* Content area */}
        <main className="relative flex-1 overflow-hidden bg-white px-8 py-8">{children}</main>

        {/* Mock checklist (positioned above the AI-Panel button) */}
        <div className="pointer-events-none fixed bottom-28 right-6 w-[320px] rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/10">
          <button
            data-tour="checklist-trigger"
            className="flex w-full items-center gap-3 rounded-2xl bg-gradient-to-br from-indigo-50/60 via-white to-orange-50/40 px-4 py-3 text-left"
          >
            <div className="flex size-9 items-center justify-center rounded-xl bg-white text-indigo-600 shadow-sm ring-1 ring-slate-200">
              <ListChecks className="size-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-[13px] font-semibold text-slate-900">Setup-Checkliste</span>
                <span className="rounded-full bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  1/7
                </span>
              </div>
              <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-slate-100">
                <div className="h-full w-[14%] rounded-full bg-gradient-to-r from-indigo-500 via-violet-500 to-orange-500" />
              </div>
            </div>
          </button>
        </div>

        {/* Mock AI-Panel floating button */}
        <button
          data-tour="ai-panel-trigger"
          className="pointer-events-none fixed bottom-6 right-6 z-40 flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-200/50"
          aria-hidden
        >
          <Sparkles className="size-6" />
        </button>
      </div>
    </div>
  );
}

function DotIcon() {
  return <span className="size-1.5 rounded-full bg-current opacity-60" />;
}

function SidebarItem({
  icon,
  label,
  active,
  tour,
}: {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  tour?: string;
}) {
  return (
    <a
      href="#"
      data-tour={tour}
      className={
        "flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors " +
        (active
          ? "bg-white/[0.08] text-white shadow-sm"
          : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200")
      }
    >
      {icon}
      {label}
    </a>
  );
}

/* ───────── Surface-specific mocks ───────── */

export function MockDashboardKpis() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Willkommen zurück 👋
        </h1>
        <p className="mt-1 text-sm text-slate-500">Hier ist dein Überblick über alle Kunden.</p>
      </div>
      <div className="grid grid-cols-3 gap-4">
        {[
          { label: "Aktive Kunden", value: "0" },
          { label: "Live-Kampagnen", value: "0" },
          { label: "Ø ROAS", value: "—" },
        ].map((kpi) => (
          <div key={kpi.label} className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {kpi.label}
            </div>
            <div className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">
              {kpi.value}
            </div>
          </div>
        ))}
      </div>
      <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-6 py-12 text-center">
        <p className="text-[13px] text-slate-500">
          Sobald dein erster Kunde live ist, siehst du hier die wichtigsten Bewegungen.
        </p>
      </div>
    </div>
  );
}

export function MockClientWizard() {
  const steps = ["Basis", "Kontext", "Analyse", "Meta", "Portal"];
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div data-tour="wizard-stepper">
        <div className="flex items-center justify-between">
          {steps.map((s, i) => (
            <div key={s} className="flex flex-col items-center gap-1.5">
              <div
                className={
                  "flex size-9 items-center justify-center rounded-full text-sm font-semibold " +
                  (i === 0
                    ? "bg-orange-500 text-white"
                    : "bg-slate-100 text-slate-400")
                }
              >
                {i + 1}
              </div>
              <span className="text-[11px] font-medium text-slate-500">{s}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-lg font-semibold tracking-tight text-slate-900">
          Basis-Informationen
        </h2>
        <div className="mt-5 space-y-4">
          <FormRow label="Name des Kunden" placeholder="z.B. Beispiel-Marke GmbH" />
          <FormRow label="Branche" placeholder="z.B. E-Commerce" />
          <FormRow label="Website" placeholder="https://…" />
        </div>
        <div className="mt-6 flex justify-between border-t border-slate-100 pt-4">
          <span className="text-[12px] text-slate-400">Schritt 1 / 5</span>
          <button className="rounded-lg bg-slate-900 px-4 py-2 text-[13px] font-medium text-white">
            Weiter
          </button>
        </div>
      </div>
    </div>
  );
}

function FormRow({ label, placeholder }: { label: string; placeholder: string }) {
  return (
    <div>
      <label className="mb-1.5 block text-[12px] font-medium text-slate-700">{label}</label>
      <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-400">
        {placeholder}
      </div>
    </div>
  );
}

export function MockClientDetail() {
  const tabs: { key: string; label: string }[] = [
    { key: "analyse", label: "Analyse" },
    { key: "strategie", label: "Strategie" },
    { key: "creatives", label: "Creatives" },
    { key: "kampagnen", label: "Kampagnen" },
    { key: "kalender", label: "Kalender" },
    { key: "auswertung", label: "Auswertung" },
  ];
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex size-10 items-center justify-center rounded-xl bg-slate-100 text-slate-500 font-bold">
          B
        </div>
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Beispiel-Marke GmbH
          </h1>
          <p className="text-[12px] text-slate-500">E-Commerce · 50k–100k Budget</p>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside data-tour="client-tabs" className="rounded-2xl border border-slate-200 bg-white p-3">
          <div className="mb-2 px-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Workflow
          </div>
          {tabs.map((t, i) => (
            <button
              key={t.key}
              type="button"
              data-tour={`client-tab-${t.key}`}
              className={
                "flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-[13px] transition-colors " +
                (i === 2
                  ? "bg-orange-50/80 font-semibold text-slate-900"
                  : "text-slate-500 hover:bg-slate-50")
              }
            >
              <span className="size-1.5 rounded-full bg-current opacity-50" />
              {t.label}
            </button>
          ))}
        </aside>
        <div className="space-y-4">
          {/* Creatives Sub-Tabs */}
          <div data-tour="creatives-sub-tabs" className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50/60 p-1">
            {[
              { key: "overview", label: "Übersicht", icon: Eye, active: true },
              { key: "library", label: "Bibliothek", icon: LayoutGrid, active: false },
              { key: "suggestions", label: "Vorschläge", icon: Lightbulb, active: false },
              { key: "beta", label: "Beta Studio", icon: FlaskConical, active: false, beta: true },
            ].map((s) => (
              <button
                key={s.key}
                data-tour={`creatives-sub-tab-${s.key}`}
                className={
                  "flex items-center gap-1.5 rounded-lg px-3 py-2 text-[13px] font-medium transition-all " +
                  (s.active
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-500 hover:text-slate-900")
                }
              >
                <s.icon className="size-3.5" />
                {s.label}
                {s.beta ? (
                  <span className="ml-1 rounded-full border border-orange-200 px-1.5 py-0 text-[10px] font-medium text-orange-600">
                    Beta
                  </span>
                ) : null}
              </button>
            ))}
          </div>

          {/* KPI Cards */}
          <div data-tour="creatives-kpis" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { v: 2, l: "Creatives", color: "amber" },
              { v: 1, l: "Freigaben offen", color: "amber" },
              { v: 0, l: "Upload Risiken", color: "emerald" },
              { v: 0, l: "Live", color: "emerald" },
              { v: 0, l: "Iterationen", color: "emerald" },
              { v: 1, l: "Fehlende Formate", color: "amber" },
            ].map((k, i) => (
              <div
                key={i}
                className={
                  "rounded-xl border p-3 " +
                  (k.color === "amber"
                    ? "border-amber-200 bg-amber-50/50"
                    : "border-emerald-200 bg-emerald-50/30")
                }
              >
                <div className="text-2xl font-semibold text-slate-900">{k.v}</div>
                <div className="text-[11px] font-medium text-slate-500">{k.l}</div>
              </div>
            ))}
          </div>

          {/* Strategist Box */}
          <div data-tour="creatives-strategist" className="rounded-2xl border border-indigo-100 bg-indigo-50/30 p-5">
            <div className="mb-2 flex items-center gap-2">
              <Sparkles className="size-4 text-indigo-600" />
              <h3 className="text-sm font-semibold text-indigo-900">Creative Strategist</h3>
            </div>
            <p className="text-[13px] leading-relaxed text-indigo-900/80">
              2 Creatives (2 Bilder, 0 Videos). 1 Creatives warten auf Kundenfreigabe. Kalender hat 8
              Lücken in den nächsten 2 Wochen. Fehlende Formate: video.
            </p>
          </div>

          {/* Quick action row */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="mb-3 text-sm font-semibold text-slate-900">Nächste Schritte</h3>
            <div className="space-y-2">
              {[
                "1 Creatives warten auf Freigabe",
                "1 Format fehlt (video)",
                "8 Tage ohne Content im Kalender",
              ].map((t) => (
                <div
                  key={t}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/40 px-3 py-2 text-[12px] text-slate-700"
                >
                  <span>{t}</span>
                  <span className="text-indigo-600">→</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function MockBrain() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">Brain</h1>
          <p className="text-[12px] text-slate-500">
            KI-gesteuerte Kampagnen-Optimierung & Approval Queue
          </p>
        </div>
        <select
          data-tour="brain-client-selector"
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
        >
          <option>Beispiel-Marke GmbH</option>
        </select>
      </div>
      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-5">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Aktueller Modus</h3>
          <p className="mt-1 text-[12px] text-slate-500">
            <span className="font-medium text-slate-700">Manuell (DEMO)</span> · jede Aktion braucht
            deine Freigabe.
          </p>
        </div>
        <div data-tour="brain-autonomy" className="flex items-center gap-2">
          <button className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600">
            <ShieldCheck className="size-3.5" /> Einstellungen
          </button>
          <button className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white">
            Brain-Zyklus starten
          </button>
        </div>
      </div>
      <div data-tour="brain-action-queue" className="rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-900">Approval Queue</h3>
            <span className="rounded-full bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-700">
              3
            </span>
          </div>
        </div>
        <ul className="divide-y divide-slate-100">
          {[
            { type: "Pause schwache Anzeige", reason: "ROAS unter Threshold seit 48h", risk: "low" },
            { type: "Skaliere Budget +20%", reason: "Top-Performer mit konstanter Performance", risk: "medium" },
            { type: "Neuer Hook-Test", reason: "Fatigue-Indikator > 0.7", risk: "low" },
          ].map((a, i) => (
            <li key={i} className="flex items-start gap-3 px-5 py-4">
              <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                <Brain className="size-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-semibold text-slate-900">{a.type}</div>
                <p className="mt-0.5 text-[12px] text-slate-500">{a.reason}</p>
              </div>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-600">
                {a.risk}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div data-tour="brain-decisions" className="rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h3 className="text-sm font-semibold text-slate-900">Letzte Entscheidungen</h3>
          <span className="text-[11px] text-slate-400">3 von 24</span>
        </div>
        <ul className="divide-y divide-slate-100">
          {[
            { type: "PAUSE_AD", reason: "Confidence 0.91 — ROAS 1.2 (Ziel >2.0)", time: "vor 2 h" },
            { type: "SCALE_BUDGET_UP", reason: "Confidence 0.88 — stabile CPA", time: "vor 5 h" },
            { type: "NEW_HOOK_TEST", reason: "Confidence 0.74 — Fatigue 0.82", time: "gestern" },
          ].map((d, i) => (
            <li key={i} className="flex items-center justify-between px-5 py-3 text-[12px]">
              <span className="font-mono text-slate-700">{d.type}</span>
              <span className="flex-1 px-3 text-slate-500">{d.reason}</span>
              <span className="text-slate-400">{d.time}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function MockClientList() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">Kunden</h1>
        <button className="inline-flex items-center gap-1.5 rounded-lg bg-orange-500 px-3.5 py-2 text-[13px] font-medium text-white">
          <Plus className="size-3.5" /> Neuer Kunde
        </button>
      </div>
      <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-6 py-16 text-center">
        <p className="text-[13px] text-slate-500">Noch keine Kunden — leg los.</p>
      </div>
    </div>
  );
}
