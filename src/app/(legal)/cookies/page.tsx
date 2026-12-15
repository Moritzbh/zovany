import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Cookie-Richtlinie — Zovany",
  description: "Informationen zu Cookies und Speichertechnologien bei Zovany.",
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-[16px] font-semibold text-slate-900">{title}</h2>
      <div className="mt-3 space-y-3 text-[14px] leading-relaxed text-slate-600">{children}</div>
    </section>
  );
}

export default function CookiesPage() {
  return (
    <article className="legal-content">
      <h1 className="text-[28px] font-bold tracking-tight text-slate-900 sm:text-3xl">
        Cookie-Richtlinie
      </h1>
      <p className="mt-2 text-[14px] text-slate-400">Stand: März 2026</p>

      <div className="mt-12 space-y-10">

        <Section title="Was sind Cookies?">
          <p>
            Cookies sind kleine Textdateien, die von Websites auf Ihrem Gerät gespeichert werden.
            Sie dienen dazu, die Funktionalität der Website sicherzustellen und Ihr Nutzungserlebnis
            zu verbessern.
          </p>
          <p>
            Neben Cookies nutzen wir auch localStorage — eine ähnliche Technologie, die
            Daten lokal in Ihrem Browser speichert.
          </p>
        </Section>

        <Section title="Welche Technologien nutzen wir?">
          <p>
            Wir verwenden aktuell <strong>ausschließlich technisch notwendige</strong> Cookies
            und Speichertechnologien. Diese sind für den Betrieb der Plattform zwingend
            erforderlich und können nicht deaktiviert werden.
          </p>

          {/* Notwendige Cookies */}
          <div className="mt-4">
            <h3 className="text-[14px] font-semibold text-slate-800 mb-3">
              Technisch notwendige Cookies
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-[13px] border-collapse">
                <thead>
                  <tr className="border-b border-slate-200">
                    <th className="py-2 pr-4 text-left font-semibold text-slate-700">Name</th>
                    <th className="py-2 pr-4 text-left font-semibold text-slate-700">Anbieter</th>
                    <th className="py-2 pr-4 text-left font-semibold text-slate-700">Zweck</th>
                    <th className="py-2 text-left font-semibold text-slate-700">Laufzeit</th>
                  </tr>
                </thead>
                <tbody className="text-slate-600">
                  <tr className="border-b border-slate-100">
                    <td className="py-2 pr-4 font-mono text-[12px]">authjs.session-token</td>
                    <td className="py-2 pr-4">Zovany</td>
                    <td className="py-2 pr-4">Authentifizierung der Login-Session</td>
                    <td className="py-2">Session</td>
                  </tr>
                  <tr className="border-b border-slate-100">
                    <td className="py-2 pr-4 font-mono text-[12px]">portal_session_*</td>
                    <td className="py-2 pr-4">Zovany</td>
                    <td className="py-2 pr-4">Authentifizierung der Portal-Session</td>
                    <td className="py-2">7 Tage</td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-4 font-mono text-[12px]">zovany_cookie_consent</td>
                    <td className="py-2 pr-4">Zovany</td>
                    <td className="py-2 pr-4">Speicherung Ihrer Cookie-Einstellung</td>
                    <td className="py-2">365 Tage</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* localStorage */}
          <div className="mt-6">
            <h3 className="text-[14px] font-semibold text-slate-800 mb-3">
              Lokale Speicherung (localStorage)
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-[13px] border-collapse">
                <thead>
                  <tr className="border-b border-slate-200">
                    <th className="py-2 pr-4 text-left font-semibold text-slate-700">Schlüssel</th>
                    <th className="py-2 pr-4 text-left font-semibold text-slate-700">Zweck</th>
                    <th className="py-2 text-left font-semibold text-slate-700">Laufzeit</th>
                  </tr>
                </thead>
                <tbody className="text-slate-600">
                  <tr>
                    <td className="py-2 pr-4 font-mono text-[12px]">zovany_brain_intro_*</td>
                    <td className="py-2 pr-4">Merkt sich, ob der Einführungs-Dialog angezeigt wurde</td>
                    <td className="py-2">Permanent (bis manuell gelöscht)</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </Section>

        <Section title="Keine Tracking- oder Marketing-Cookies">
          <p>
            Wir setzen derzeit <strong>keine</strong> Cookies oder Technologien für
            folgende Zwecke ein:
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li>Analyse des Nutzerverhaltens (z.&thinsp;B. Google Analytics)</li>
            <li>Werbung oder Remarketing (z.&thinsp;B. Meta Pixel, Google Ads)</li>
            <li>Social-Media-Tracking</li>
            <li>Personalisierte Werbung</li>
          </ul>
          <p>
            Sollte sich dies in Zukunft ändern, werden wir diese Cookie-Richtlinie
            entsprechend aktualisieren und Ihre Einwilligung über den Cookie-Banner
            einholen.
          </p>
        </Section>

        <Section title="Ihre Einstellungen verwalten">
          <p>
            Über den Cookie-Banner, der beim ersten Besuch angezeigt wird, können Sie
            Ihre Einstellungen jederzeit anpassen. Derzeit ist nur die Kategorie
            &bdquo;Technisch notwendig&ldquo; aktiv.
          </p>
          <p>
            Darüber hinaus können Sie Cookies in Ihren Browser-Einstellungen verwalten
            oder löschen. Bitte beachten Sie, dass das Blockieren notwendiger Cookies
            die Funktionalität der Plattform einschränken kann.
          </p>
        </Section>

        <Section title="Weitere Informationen">
          <p>
            Detaillierte Informationen zum Datenschutz finden Sie in unserer{" "}
            <Link href="/datenschutz" className="text-indigo-600 hover:text-indigo-500 transition-colors">
              Datenschutzerklärung
            </Link>
            .
          </p>
          <p>
            Bei Fragen wenden Sie sich bitte an:{" "}
            <a href="mailto:info@example.invalid" className="text-indigo-600 hover:text-indigo-500 transition-colors">
              info@example.invalid
            </a>
          </p>
        </Section>
      </div>
    </article>
  );
}
