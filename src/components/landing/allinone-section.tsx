import { CheckCircle2, XCircle } from "lucide-react";

const chaos = [
  "Separate AI-Abos für jedes Tool",
  "Eigene API-Keys verwalten und bezahlen",
  "ChatGPT + Midjourney + Canva + Meta",
  "Copy-Paste zwischen 5 verschiedenen Tools",
  "KI-Kosten pro Kunde unkontrollierbar",
];

const adflow = [
  "Eine Plattform für den kompletten Workflow",
  "Alle KI-Dienste zentral integriert",
  "Keine eigenen API-Keys — transparente Token-Abrechnung",
  "End-to-End in einer Oberfläche",
  "Nur Meta API pro Endkunde – der Rest läuft über Zovany",
];

export function AllInOneSection() {
  return (
    <section className="relative py-32 overflow-hidden">
      <div className="absolute inset-0 gradient-section-glow-orange" />

      <div className="relative mx-auto max-w-6xl px-6">
        <div className="text-center mb-16">
          <p className="mb-4 text-sm font-semibold uppercase tracking-widest text-orange-500">
            All-in-One
          </p>
          <h2 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-5xl max-w-3xl mx-auto">
            Kein Tool-Stack.
            <span className="text-gradient-orange"> Eine zentrale KI-Infrastruktur.</span>
          </h2>
          <p className="mt-6 text-lg text-slate-600 max-w-2xl mx-auto">
            Vergiss API-Key-Management, separate AI-Abos und das Jonglieren
            zwischen verschiedenen Tools. Zovany bündelt alles in einer
            Plattform — du zahlst nur die Tokens, die du nutzt.
          </p>
        </div>

        {/* Comparison */}
        <div className="grid gap-6 sm:grid-cols-2 max-w-4xl mx-auto">
          {/* Old way */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-8">
            <div className="flex items-center gap-3 mb-6">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-200">
                <XCircle className="h-4 w-4 text-slate-500" />
              </div>
              <h3 className="text-lg font-semibold text-slate-600">
                Heute: Tool-Chaos
              </h3>
            </div>
            <div className="space-y-3">
              {chaos.map((item, i) => (
                <div key={i} className="flex items-center gap-3">
                  <XCircle className="h-4 w-4 text-slate-400 shrink-0" />
                  <span className="text-sm text-slate-500 line-through decoration-slate-300">{item}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Zovany way */}
          <div className="rounded-2xl border border-orange-100 bg-orange-50/50 p-8 glow-orange-sm">
            <div className="flex items-center gap-3 mb-6">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-50">
                <CheckCircle2 className="h-4 w-4 text-orange-500" />
              </div>
              <h3 className="text-lg font-semibold text-slate-900">
                Zovany: Eine Plattform
              </h3>
            </div>
            <div className="space-y-3">
              {adflow.map((item, i) => (
                <div key={i} className="flex items-center gap-3">
                  <CheckCircle2 className="h-4 w-4 text-orange-500 shrink-0" />
                  <span className="text-sm text-slate-700">{item}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Bottom message */}
        <div className="mt-12 text-center">
          <p className="text-sm text-slate-500">
            Die einzige Verbindung, die pro Kunde eingerichtet wird:{" "}
            <span className="font-medium text-slate-700">der Meta Business Account</span>.
            <br />
            Alle KI-Dienste laufen zentral über Zovany.
          </p>
        </div>
      </div>
    </section>
  );
}
