import {
  Brain,
  Building2,
  Users,
  Sparkles,
  Server,
  ArrowDown,
  CheckCircle2,
  Zap,
} from "lucide-react";

const benefits = [
  {
    icon: Server,
    title: "Keine eigenen API-Keys",
    desc: "Alle KI-Dienste laufen zentral über Zovany. Keine Setups, keine externen Abhängigkeiten — transparente Token-Abrechnung pro Kunde.",
  },
  {
    icon: Users,
    title: "Nur Meta pro Endkunde",
    desc: "Die einzige individuelle Anbindung ist der Meta Business Account des Kunden. Die KI-Services laufen zentral — deine Freigaben bestimmen jede Aktion.",
  },
  {
    icon: Zap,
    title: "Sofort skalierbar",
    desc: "Neuer Kunde? Onboarden, Meta verbinden, fertig. Kein technischer Overhead, keine KI-Abhängigkeiten auf Kundenseite.",
  },
  {
    icon: Sparkles,
    title: "Plattform wird intelligenter",
    desc: "Mit jeder Agentur und jedem Kunden erkennt Zovany neue Muster und optimiert sich agenturübergreifend weiter.",
  },
];

export function InfrastructureSection() {
  return (
    <section className="relative py-32 overflow-hidden">
      <div className="absolute inset-0 gradient-section-glow" />

      <div className="relative mx-auto max-w-6xl px-6">
        {/* Header */}
        <div className="text-center mb-20">
          <p className="mb-4 text-sm font-semibold uppercase tracking-widest text-indigo-500">
            Infrastruktur
          </p>
          <h2 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-5xl max-w-4xl mx-auto">
            Jeder Kunde lernt für sich.
            <br />
            <span className="text-gradient-hero-warm">Zovany lernt für alle.</span>
          </h2>
          <p className="mt-6 text-lg text-slate-600 max-w-2xl mx-auto">
            Keine Tool-Sammlung. Keine API-Zettelwirtschaft. Zovany übernimmt
            die komplette KI-Infrastruktur für deine Agentur – zentral
            bereitgestellt, individuell lernend.
          </p>
        </div>

        {/* 3-Tier Architecture Visual */}
        <div className="max-w-3xl mx-auto mb-20">
          {/* Tier 1: Intelligence Core */}
          <div className="relative rounded-2xl border border-violet-200 bg-violet-50 p-6 sm:p-8 glow-accent-sm">
            <div className="flex items-center gap-4 mb-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-violet-50 border border-violet-200">
                <Brain className="h-6 w-6 text-violet-500" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">Zovany Intelligence Core</h3>
                <p className="text-xs text-violet-600/70">Zentrales Plattform-Gehirn · lernt agenturübergreifend</p>
              </div>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed mb-4">
              Erkennt Muster über alle Agenturen und Kunden hinweg. Optimiert
              Strategien, Benchmarks und Creative-Logik kontinuierlich auf Plattformebene.
            </p>
            <div className="flex flex-wrap gap-2">
              {["Analyse-Engine", "Creative-Generierung", "Trend-Research", "Performance-Optimierung"].map((cap, i) => (
                <span
                  key={i}
                  className="inline-flex items-center gap-1.5 rounded-md border border-violet-100 bg-violet-50 px-3 py-1.5 text-xs font-medium text-violet-600"
                >
                  <CheckCircle2 className="h-3 w-3" />
                  {cap}
                </span>
              ))}
              <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50/80 px-3 py-1.5 text-xs text-slate-500">
                Alles zentral bereitgestellt – keine eigenen API-Keys nötig
              </span>
            </div>

            {/* Connection arrows */}
            <div className="flex items-center justify-center mt-6 gap-2">
              <div className="h-px flex-1 bg-gradient-to-r from-transparent to-violet-500/20" />
              <ArrowDown className="h-4 w-4 text-violet-500/50" />
              <div className="h-px flex-1 bg-gradient-to-l from-transparent to-violet-500/20" />
            </div>
          </div>

          {/* Tier 2: Agency Workspaces */}
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            {["Agentur A", "Agentur B", "Agentur C"].map((agency, i) => (
              <div
                key={i}
                className="relative rounded-xl border border-indigo-100 bg-indigo-50/50 p-4"
              >
                <div className="flex items-center gap-2.5 mb-3">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50">
                    <Building2 className="h-4 w-4 text-indigo-500" />
                  </div>
                  <span className="text-sm font-semibold text-slate-900">{agency}</span>
                </div>

                {/* Client Brains */}
                <div className="space-y-2">
                  {[1, 2, 3].map((client) => (
                    <div
                      key={client}
                      className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
                    >
                      <div className="flex h-5 w-5 items-center justify-center rounded-md bg-emerald-50">
                        <Brain className="h-3 w-3 text-emerald-500" />
                      </div>
                      <span className="text-[11px] text-slate-600">Kunde {client}</span>
                      <div className="ml-auto h-1.5 w-1.5 rounded-full bg-emerald-400/60" />
                    </div>
                  ))}
                </div>

                {/* Connection arrow up */}
                <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                  <div className="h-3 w-px bg-gradient-to-b from-violet-500/30 to-indigo-500/30" />
                </div>
              </div>
            ))}
          </div>

          {/* Legend */}
          <div className="mt-8 flex flex-wrap items-center justify-center gap-6">
            <div className="flex items-center gap-2">
              <div className="h-2.5 w-2.5 rounded-full bg-violet-400/60" />
              <span className="text-xs text-slate-500">Plattform-Intelligenz</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="h-2.5 w-2.5 rounded-full bg-indigo-400/60" />
              <span className="text-xs text-slate-500">Agentur-Workspace</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="h-2.5 w-2.5 rounded-full bg-emerald-400/60" />
              <span className="text-xs text-slate-500">Client Brain (eigene Instanz)</span>
            </div>
          </div>
        </div>

        {/* Benefits Grid */}
        <div className="grid gap-4 sm:grid-cols-2 max-w-4xl mx-auto">
          {benefits.map((benefit, i) => (
            <div
              key={i}
              className="flex items-start gap-4 rounded-xl card-premium p-6"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-50">
                <benefit.icon className="h-5 w-5 text-indigo-500" />
              </div>
              <div>
                <h4 className="text-sm font-semibold text-slate-900 mb-1">{benefit.title}</h4>
                <p className="text-sm leading-relaxed text-slate-500">{benefit.desc}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Bottom message */}
        <div className="mt-12 text-center">
          <p className="text-sm text-slate-500">
            Deine Agentur bekommt eine vollständige KI-Infrastruktur.{" "}
            <span className="text-slate-700">
              Ohne Setup-Aufwand, ohne externe Abhängigkeiten.
            </span>
          </p>
        </div>
      </div>
    </section>
  );
}
