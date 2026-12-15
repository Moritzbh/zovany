import {
  Brain,
  Layers,
  Target,
  Lightbulb,
  RefreshCcw,
  BookOpen,
  TrendingUp,
  ArrowRight,
  Sparkles,
} from "lucide-react";

const knowledgeLayers = [
  {
    icon: Target,
    label: "Analyse-Logik",
    desc: "Zielgruppen, Marktstrukturen und Wettbewerbsmuster systematisch auswerten",
  },
  {
    icon: Lightbulb,
    label: "Strategie-Frameworks",
    desc: "Erprobte Prinzipien für Angles, Hooks und Creative-Richtungen",
  },
  {
    icon: Layers,
    label: "Creative-Entscheidungen",
    desc: "Fundierte Logik für Formate, Varianten und Botschaften",
  },
  {
    icon: Brain,
    label: "Performance-Muster",
    desc: "Erkenntnisse darüber, was funktioniert – und warum",
  },
];

const updateSignals = [
  "Neue Plattform-Mechaniken",
  "Veränderte Audience-Muster",
  "Creative-Trends & Formate",
  "Hook- und Angle-Entwicklungen",
  "Branchen-spezifische Learnings",
  "Performance-Benchmarks",
];

export function KnowledgeSection() {
  return (
    <section className="relative py-32 overflow-hidden">
      <div className="absolute inset-0 gradient-section-glow" />

      <div className="relative mx-auto max-w-6xl px-6">
        {/* Header */}
        <div className="text-center mb-20">
          <p className="mb-4 text-sm font-semibold uppercase tracking-widest text-indigo-500">
            Marketing Intelligence
          </p>
          <h2 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-5xl max-w-4xl mx-auto">
            Nicht nur KI.
            <span className="text-gradient-hero-warm">
              {" "}
              Integriertes Marketing-Verständnis.
            </span>
          </h2>
          <p className="mt-6 text-lg text-slate-600 max-w-2xl mx-auto">
            Zovany basiert nicht auf generischer Automatisierung, sondern auf tief
            integrierter Marketing-Logik. Systematisiertes Know-how prägt jede
            Analyse, jede Strategie und jede Creative-Entscheidung.
          </p>
        </div>

        {/* Two-part layout */}
        <div className="grid gap-8 lg:grid-cols-2">
          {/* Part 1: Deep Knowledge */}
          <div className="rounded-2xl border border-slate-200 bg-white p-8 glow-accent-sm">
            <div className="flex items-center gap-3 mb-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50">
                <Brain className="h-5 w-5 text-indigo-500" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  Systematisiertes Marketing-Wissen
                </h3>
                <p className="text-xs text-slate-500">
                  Tief in die Systemlogik integriert
                </p>
              </div>
            </div>

            <p className="text-sm leading-relaxed text-slate-600 mb-6">
              Nicht generischer Output, sondern Ergebnisse mit Marketing-Verstand.
              Umfassende Prinzipien, Muster und Erkenntnisse wurden in die
              Systemlogik eingearbeitet – und wirken auf jedes Ergebnis.
            </p>

            {/* Knowledge layers */}
            <div className="space-y-3">
              {knowledgeLayers.map((layer, i) => (
                <div
                  key={i}
                  className="flex items-start gap-3 rounded-lg border border-slate-100 bg-slate-50 p-3.5"
                >
                  <layer.icon className="h-4 w-4 text-indigo-500 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-sm font-medium text-slate-900">
                      {layer.label}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">{layer.desc}</p>
                  </div>
                </div>
              ))}
            </div>

            {/* Bottom quote */}
            <div className="mt-6 flex items-center gap-2 rounded-full border border-indigo-100 bg-indigo-50 px-4 py-2">
              <Sparkles className="h-3 w-3 text-indigo-500" />
              <span className="text-xs font-medium text-indigo-600">
                Marketing-Wissen, das auf jedes Ergebnis wirkt
              </span>
            </div>
          </div>

          {/* Part 2: Continuous Learning */}
          <div className="rounded-2xl border border-slate-200 bg-white p-8">
            <div className="flex items-center gap-3 mb-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50">
                <RefreshCcw className="h-5 w-5 text-emerald-500" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  Plattform, die mitlernt
                </h3>
                <p className="text-xs text-slate-500">
                  Agenturübergreifend optimiert · laufend aktualisiert
                </p>
              </div>
            </div>

            <p className="text-sm leading-relaxed text-slate-600 mb-6">
              Zovany wird mit jeder Nutzung besser. Die Plattform erkennt
              agenturübergreifend Muster, validiert Strategien und integriert
              neue Erkenntnisse aus dem Markt – kontinuierlich und automatisch.
            </p>

            {/* Update flow visualization */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-5">
              {/* Signal sources */}
              <div className="flex items-center gap-2 mb-4">
                <BookOpen className="h-3.5 w-3.5 text-emerald-500" />
                <span className="text-xs font-semibold uppercase tracking-wider text-emerald-500">
                  Aktuelle Signale
                </span>
              </div>

              <div className="flex flex-wrap gap-2 mb-5">
                {updateSignals.map((signal, i) => (
                  <span
                    key={i}
                    className="inline-block rounded-md border border-slate-200 bg-slate-50/80 px-2.5 py-1.5 text-xs text-slate-600"
                  >
                    {signal}
                  </span>
                ))}
              </div>

              {/* Flow arrow */}
              <div className="flex items-center gap-3 mb-5">
                <div className="h-px flex-1 bg-gradient-to-r from-transparent via-emerald-500/20 to-transparent" />
                <div className="flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1">
                  <ArrowRight className="h-3 w-3 text-emerald-500" />
                  <span className="text-[10px] font-medium text-emerald-600">
                    Kuratiert &amp; integriert
                  </span>
                </div>
                <div className="h-px flex-1 bg-gradient-to-r from-transparent via-emerald-500/20 to-transparent" />
              </div>

              {/* Result */}
              <div className="flex items-center gap-3 rounded-lg border border-emerald-100 bg-emerald-50/50 p-3">
                <TrendingUp className="h-4 w-4 text-emerald-500 shrink-0" />
                <div>
                  <p className="text-xs font-medium text-slate-900">
                    Systemlogik aktualisiert
                  </p>
                  <p className="text-[10px] text-slate-500">
                    Analyse, Strategie und Creative-Entscheidungen basieren auf
                    aktuellem Wissen
                  </p>
                </div>
              </div>
            </div>

            {/* Bottom quotes */}
            <div className="mt-6 flex flex-wrap gap-2">
              {[
                "Mehr Agenturen. Mehr Daten. Bessere Ergebnisse für alle.",
                "So bleibt die Plattform nah an dem, was wirklich funktioniert.",
              ].map((q, i) => (
                <span
                  key={i}
                  className="inline-block rounded-full border border-emerald-100 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-600"
                >
                  {q}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
