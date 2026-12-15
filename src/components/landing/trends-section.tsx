import { Globe, TrendingUp, Newspaper, Radio } from "lucide-react";

const signals = [
  {
    icon: TrendingUp,
    label: "Branchentrends",
    desc: "Aktuelle Entwicklungen und Shifts in der Branche des Kunden.",
  },
  {
    icon: Globe,
    label: "Hooks & Angles",
    desc: "Funktionierende Hooks und Messaging-Patterns im Markt.",
  },
  {
    icon: Newspaper,
    label: "News & Themen",
    desc: "Relevante Nachrichten und Gesprächsthemen rund um den Kunden.",
  },
  {
    icon: Radio,
    label: "Marktsignale",
    desc: "Wettbewerber-Aktivität, saisonale Muster und Audience-Shifts.",
  },
];

export function TrendsSection() {
  return (
    <section className="relative py-32 overflow-hidden">
      <div className="absolute inset-0 gradient-section-glow" />

      <div className="relative mx-auto max-w-6xl px-6">
        <div className="text-center mb-16">
          <p className="mb-4 text-sm font-semibold uppercase tracking-widest text-indigo-500">
            Trend Research
          </p>
          <h2 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-5xl max-w-3xl mx-auto">
            Creatives basierend auf
            <span className="text-gradient-hero-warm"> aktueller Marktrealität.</span>
          </h2>
          <p className="mt-6 text-lg text-slate-600 max-w-2xl mx-auto">
            Die meisten AI-Tools generieren generischen Content im Vakuum.
            Zovany recherchiert vor jeder Generation aktiv Trends, Themen und
            relevante Marktsignale rund um deinen Kunden.
          </p>
        </div>

        <div className="relative max-w-4xl mx-auto">
          {/* Visual: Research flow */}
          <div className="rounded-2xl border border-slate-200 bg-white p-8 glow-accent-sm">
            {/* Input: Data sources */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
              {signals.map((signal, i) => (
                <div
                  key={i}
                  className="flex flex-col items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-5 text-center transition-all hover:border-indigo-200"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50">
                    <signal.icon className="h-5 w-5 text-indigo-500" />
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900">{signal.label}</h4>
                    <p className="text-xs text-slate-500 mt-1">{signal.desc}</p>
                  </div>
                </div>
              ))}
            </div>

            {/* Flow indicator */}
            <div className="flex items-center justify-center gap-3 mb-8">
              <div className="h-px flex-1 bg-gradient-to-r from-transparent to-indigo-500/30" />
              <div className="flex h-8 w-8 items-center justify-center rounded-full border border-indigo-200 bg-indigo-50">
                <TrendingUp className="h-4 w-4 text-indigo-500" />
              </div>
              <div className="h-px flex-1 bg-gradient-to-l from-transparent to-indigo-500/30" />
            </div>

            {/* Output: Contextualized creative */}
            <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-6">
              <div className="flex items-center gap-3 mb-4">
                <div className="h-2 w-2 rounded-full bg-indigo-400 animate-pulse" />
                <span className="text-sm font-medium text-indigo-600">
                  Kontextualisierter Creative Output
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-lg bg-slate-50/80 p-3 border border-slate-100">
                  <span className="text-xs text-slate-500">Angle</span>
                  <p className="text-sm text-slate-700 mt-1">Trend-basierter Hook mit aktueller Relevanz</p>
                </div>
                <div className="rounded-lg bg-slate-50/80 p-3 border border-slate-100">
                  <span className="text-xs text-slate-500">Copy</span>
                  <p className="text-sm text-slate-700 mt-1">Messaging auf Basis aktueller Marktsprache</p>
                </div>
                <div className="rounded-lg bg-slate-50/80 p-3 border border-slate-100">
                  <span className="text-xs text-slate-500">Visual</span>
                  <p className="text-sm text-slate-700 mt-1">Design-Richtung inspiriert von aktuellen Patterns</p>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom message */}
          <p className="mt-8 text-center text-sm text-slate-500">
            Kein generischer Output. Jedes Creative ist verankert in dem, was{" "}
            <span className="text-slate-700">gerade jetzt im Markt passiert</span>.
          </p>
        </div>
      </div>
    </section>
  );
}
