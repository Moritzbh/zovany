import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Widerrufsbelehrung — Zovany",
  description:
    "Widerrufsbelehrung und Erstattungsrichtlinie von Zovany für Abonnements und Credits.",
};

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24">
      <h2 className="text-[16px] font-semibold text-slate-900">{title}</h2>
      <div className="mt-3 space-y-3 text-[14px] leading-relaxed text-slate-600">
        {children}
      </div>
    </section>
  );
}

export default function WiderrufPage() {
  return (
    <article className="legal-content">
      <h1 className="text-[28px] font-bold tracking-tight text-slate-900 sm:text-3xl">
        Widerrufsbelehrung &amp; Erstattungsrichtlinie
      </h1>
      <p className="mt-2 text-[14px] text-slate-400">Stand: März 2026</p>

      <div className="mt-12 space-y-10">
        {/* §1 */}
        <Section id="widerrufsrecht" title="§ 1 Widerrufsrecht">
          <p>
            Wenn Sie Verbraucher im Sinne von § 13 BGB sind, steht Ihnen ein
            gesetzliches Widerrufsrecht zu. Gewerbliche Nutzer (B2B) sind vom
            Widerrufsrecht ausgenommen.
          </p>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 space-y-3">
            <p className="font-semibold text-slate-900">Widerrufsbelehrung</p>
            <p>
              Sie haben das Recht, binnen <strong>14 Tagen</strong> ohne Angabe
              von Gründen diesen Vertrag zu widerrufen. Die Widerrufsfrist
              beträgt 14 Tage ab dem Tag des Vertragsschlusses.
            </p>
            <p>
              Um Ihr Widerrufsrecht auszuüben, müssen Sie uns mittels einer
              eindeutigen Erklärung (z.&thinsp;B. ein per E-Mail versandter
              Brief) über Ihren Entschluss, diesen Vertrag zu widerrufen,
              informieren:
            </p>
            <p>
              Max Mustermann
              <br />
              Musterstraße 1
              <br />
              12345 Musterstadt
              <br />
              E-Mail:{" "}
              <a
                href="mailto:info@example.invalid"
                className="text-indigo-600 hover:text-indigo-500 transition-colors"
              >
                info@example.invalid
              </a>
            </p>
            <p>
              Zur Wahrung der Widerrufsfrist reicht es aus, dass Sie die
              Mitteilung über die Ausübung des Widerrufsrechts vor Ablauf der
              Widerrufsfrist absenden.
            </p>
          </div>
        </Section>

        {/* §2 */}
        <Section id="widerrufsfolgen" title="§ 2 Folgen des Widerrufs">
          <p>
            Wenn Sie diesen Vertrag widerrufen, haben wir Ihnen alle Zahlungen,
            die wir von Ihnen erhalten haben, einschließlich der
            Lieferkosten (mit Ausnahme der zusätzlichen Kosten, die sich daraus
            ergeben, dass Sie eine andere Art der Lieferung als die von uns
            angebotene, günstigste Standardlieferung gewählt haben),
            unverzüglich und spätestens binnen 14 Tagen ab dem Tag
            zurückzuzahlen, an dem die Mitteilung über Ihren Widerruf dieses
            Vertrags bei uns eingegangen ist.
          </p>
          <p>
            Für die Rückzahlung verwenden wir dasselbe Zahlungsmittel, das Sie
            bei der ursprünglichen Transaktion eingesetzt haben, es sei denn,
            mit Ihnen wurde ausdrücklich etwas anderes vereinbart. In keinem
            Fall werden Ihnen wegen dieser Rückzahlung Entgelte berechnet.
          </p>
        </Section>

        {/* §3 */}
        <Section
          id="vorzeitiger-verlust"
          title="§ 3 Vorzeitiges Erlöschen des Widerrufsrechts bei digitalen Inhalten"
        >
          <p>
            Das Widerrufsrecht erlischt vorzeitig, wenn wir mit der Ausführung
            des Vertrags begonnen haben, nachdem Sie:
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li>
              ausdrücklich zugestimmt haben, dass wir mit der Ausführung des
              Vertrags vor Ablauf der Widerrufsfrist beginnen, und
            </li>
            <li>
              Ihre Kenntnis davon bestätigt haben, dass Sie durch Ihre
              Zustimmung mit Beginn der Ausführung des Vertrags Ihr
              Widerrufsrecht verlieren.
            </li>
          </ul>
          <p>
            Bei Zovany beginnt die Ausführung des Vertrags mit der sofortigen
            Freischaltung Ihres Kontos und der KI-Funktionen nach
            Registrierung. Durch die Nutzung der Plattform nach Registrierung
            stimmen Sie dem vorzeitigen Beginn der Leistung zu und bestätigen
            die Kenntnis über den Verlust des Widerrufsrechts.
          </p>
        </Section>

        {/* §4 */}
        <Section
          id="abonnements"
          title="§ 4 Kündigung von Abonnements"
        >
          <p>
            Unabhängig vom Widerrufsrecht können Sie Ihr Abonnement jederzeit
            zum Ende des laufenden Abrechnungszeitraums kündigen. Die Kündigung
            ist möglich über:
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li>Die Kontoeinstellungen in der Plattform</li>
            <li>
              E-Mail an{" "}
              <a
                href="mailto:info@example.invalid"
                className="text-indigo-600 hover:text-indigo-500 transition-colors"
              >
                info@example.invalid
              </a>
            </li>
          </ul>
          <p>
            Nach der Kündigung bleibt Ihr Konto bis zum Ende des bezahlten
            Zeitraums aktiv. Danach wird der Zugang auf den kostenlosen Plan
            herabgestuft. Bereits gezahlte Abogebühren für den laufenden
            Zeitraum werden <strong>nicht</strong> anteilig erstattet.
          </p>
        </Section>

        {/* §5 */}
        <Section
          id="credits"
          title="§ 5 Erstattungsrichtlinie für Credits"
        >
          <p>
            Zusätzlich zum monatlichen KI-Budget (inkludierte Credits im
            Abonnement) können Nutzer Credits separat erwerben (Credit Top-Ups).
          </p>
          <p>Für Credits gelten folgende Erstattungsregeln:</p>
          <ul className="list-disc pl-5 space-y-1">
            <li>
              <strong>Nicht genutzte Credits:</strong> Innerhalb von 14 Tagen
              nach Kauf können nicht verbrauchte Credits vollständig erstattet
              werden. Senden Sie dafür eine E-Mail an info@example.invalid.
            </li>
            <li>
              <strong>Teilweise genutzte Credits:</strong> Wurden Credits
              bereits teilweise verbraucht, wird der nicht verbrauchte Anteil
              erstattet, abzüglich einer Bearbeitungsgebühr von 10&thinsp;%.
            </li>
            <li>
              <strong>Vollständig genutzte Credits:</strong> Bereits vollständig
              verbrauchte Credits sind von der Erstattung ausgeschlossen.
            </li>
            <li>
              <strong>Im Abo enthaltene Credits:</strong> Das monatliche
              KI-Budget, das im Abonnement enthalten ist, ist nicht separat
              erstattungsfähig und verfällt am Ende des Abrechnungszeitraums.
            </li>
          </ul>
        </Section>

        {/* §6 */}
        <Section
          id="erstattungsprozess"
          title="§ 6 Erstattungsprozess"
        >
          <p>Erstattungen werden wie folgt abgewickelt:</p>
          <ol className="list-decimal pl-5 space-y-1">
            <li>
              Senden Sie eine E-Mail an{" "}
              <a
                href="mailto:info@example.invalid"
                className="text-indigo-600 hover:text-indigo-500 transition-colors"
              >
                info@example.invalid
              </a>{" "}
              mit dem Betreff &bdquo;Erstattungsanfrage&ldquo; und Ihrer Konto-E-Mail.
            </li>
            <li>
              Wir prüfen Ihre Anfrage innerhalb von 3 Werktagen.
            </li>
            <li>
              Bei Genehmigung erfolgt die Rückzahlung über die ursprüngliche
              Zahlungsmethode (via Stripe) innerhalb von 5–10 Werktagen.
            </li>
          </ol>
        </Section>

        {/* §7 */}
        <Section
          id="ausnahmen"
          title="§ 7 Ausnahmen von der Erstattung"
        >
          <p>
            In folgenden Fällen ist eine Erstattung <strong>nicht</strong>{" "}
            möglich:
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li>
              Sperrung des Kontos wegen Verstoßes gegen die{" "}
              <Link
                href="/agb"
                className="text-indigo-600 hover:text-indigo-500 transition-colors"
              >
                AGB
              </Link>
            </li>
            <li>Missbrauch der Plattform oder der KI-Dienste</li>
            <li>
              Erstattungsanfragen nach mehr als 30 Tagen seit dem Kauf
            </li>
          </ul>
        </Section>

        {/* §8 */}
        <Section id="kontakt" title="§ 8 Kontakt">
          <p>
            Bei Fragen zu Widerruf, Kündigung oder Erstattungen erreichen Sie
            uns unter:
          </p>
          <p>
            Max Mustermann
            <br />
            E-Mail:{" "}
            <a
              href="mailto:info@example.invalid"
              className="text-indigo-600 hover:text-indigo-500 transition-colors"
            >
              info@example.invalid
            </a>
            <br />
            Antwortzeit: In der Regel innerhalb von 1–2 Werktagen
          </p>
        </Section>
      </div>
    </article>
  );
}
