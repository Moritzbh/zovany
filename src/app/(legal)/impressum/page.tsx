import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Impressum — Zovany",
  description: "Impressum und Anbieterkennzeichnung von Zovany.",
};

export default function ImpressumPage() {
  return (
    <article className="legal-content">
      <h1 className="text-[28px] font-bold tracking-tight text-slate-900 sm:text-3xl">
        Impressum
      </h1>
      <p className="mt-2 text-[14px] text-slate-400">
        Angaben gemäß § 5 TMG
      </p>

      <div className="mt-10 space-y-10">
        {/* Anbieter */}
        <section>
          <h2 className="text-[15px] font-semibold text-slate-900">Verantwortlich</h2>
          <div className="mt-3 text-[14px] leading-relaxed text-slate-600">
            <p>Max Mustermann</p>
            <p>Musterstraße 1</p>
            <p>12345 Musterstadt</p>
          </div>
        </section>

        {/* Kontakt */}
        <section>
          <h2 className="text-[15px] font-semibold text-slate-900">Kontakt</h2>
          <div className="mt-3 text-[14px] leading-relaxed text-slate-600">
            <p>Telefon: +49 000 0000000</p>
            <p>
              E-Mail:{" "}
              <a
                href="mailto:info@example.invalid"
                className="text-indigo-600 hover:text-indigo-500 transition-colors"
              >
                info@example.invalid
              </a>
            </p>
          </div>
        </section>

        {/* Umsatzsteuer */}
        <section>
          <h2 className="text-[15px] font-semibold text-slate-900">Umsatzsteuer</h2>
          <div className="mt-3 space-y-2 text-[14px] leading-relaxed text-slate-600">
            <p>
              Umsatzsteuer-Identifikationsnummer gemäß §&thinsp;27&thinsp;a Umsatzsteuergesetz:
              <br />
              DE000000000
            </p>
            <p>
              Kleinunternehmerregelung gemäß §&thinsp;19 UStG: Es wird keine Umsatzsteuer
              berechnet und ausgewiesen.
            </p>
          </div>
        </section>

        {/* EU-Streitschlichtung */}
        <section>
          <h2 className="text-[15px] font-semibold text-slate-900">EU-Streitschlichtung</h2>
          <div className="mt-3 text-[14px] leading-relaxed text-slate-600">
            <p>
              Die Europäische Kommission stellt eine Plattform zur
              Online-Streitbeilegung (OS) bereit:{" "}
              <a
                href="https://ec.europa.eu/consumers/odr/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-indigo-600 hover:text-indigo-500 transition-colors break-all"
              >
                https://ec.europa.eu/consumers/odr/
              </a>
            </p>
            <p className="mt-2">
              Unsere E-Mail-Adresse finden Sie oben im Impressum.
            </p>
          </div>
        </section>

        {/* Verbraucherstreitbeilegung */}
        <section>
          <h2 className="text-[15px] font-semibold text-slate-900">
            Verbraucherstreitbeilegung / Universalschlichtungsstelle
          </h2>
          <p className="mt-3 text-[14px] leading-relaxed text-slate-600">
            Wir sind nicht bereit oder verpflichtet, an Streitbeilegungsverfahren
            vor einer Verbraucherschlichtungsstelle teilzunehmen.
          </p>
        </section>
      </div>
    </article>
  );
}
