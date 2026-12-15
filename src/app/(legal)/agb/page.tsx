import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Allgemeine Geschäftsbedingungen — Zovany",
  description: "AGB von Zovany für die Nutzung der Plattform.",
};

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24">
      <h2 className="text-[16px] font-semibold text-slate-900">{title}</h2>
      <div className="mt-3 space-y-3 text-[14px] leading-relaxed text-slate-600">{children}</div>
    </section>
  );
}

export default function AGBPage() {
  return (
    <article className="legal-content">
      <h1 className="text-[28px] font-bold tracking-tight text-slate-900 sm:text-3xl">
        Allgemeine Geschäftsbedingungen
      </h1>
      <p className="mt-2 text-[14px] text-slate-400">Stand: März 2026</p>

      <div className="mt-12 space-y-10">

        {/* §1 */}
        <Section id="geltungsbereich" title="§ 1 Geltungsbereich">
          <p>
            Diese Allgemeinen Geschäftsbedingungen (AGB) gelten für die Nutzung der
            Software-as-a-Service-Plattform &bdquo;Zovany&ldquo; (nachfolgend &bdquo;Plattform&ldquo;), betrieben von:
          </p>
          <p>
            Max Mustermann<br />
            Musterstraße 1<br />
            12345 Musterstadt<br />
            E-Mail: info@example.invalid
          </p>
          <p>
            Die Plattform richtet sich an gewerbliche Nutzer (B2B), insbesondere
            Social-Media- und Marketing-Agenturen. Die Nutzung setzt die Zustimmung
            zu diesen AGB voraus.
          </p>
        </Section>

        {/* §2 */}
        <Section id="leistungen" title="§ 2 Leistungsbeschreibung">
          <p>Zovany stellt folgende Leistungen als SaaS-Plattform bereit:</p>
          <ul className="list-disc pl-5 space-y-1">
            <li>KI-gestützte Generierung von Werbetexten, Strategien und Analysen</li>
            <li>KI-gestützte Generierung von Werbebildern (Image Ads) und Video Ads</li>
            <li>Verwaltung von Endkunden und deren Markendaten</li>
            <li>Anbindung an die Meta Marketing API zur Kampagnenverwaltung</li>
            <li>White-Label-Kundenportal für Endkunden der Agentur</li>
            <li>Upload und KI-gestützte Analyse von Videomaterial</li>
            <li>Performance-Tracking und Auswertungen</li>
            <li>E-Mail-Versand (Transaktions-E-Mails und Newsletter)</li>
          </ul>
          <p>
            KI-generierte Inhalte stellen Vorschläge dar. Der Nutzer ist für die
            finale Prüfung, Freigabe und Veröffentlichung selbst verantwortlich.
          </p>
        </Section>

        {/* §3 */}
        <Section id="vertragsschluss" title="§ 3 Vertragsschluss">
          <p>
            Der Vertrag kommt durch die Registrierung eines Nutzerkontos auf der
            Plattform und die Bestätigung dieser AGB zustande.
          </p>
          <p>
            Mit der Registrierung bestätigt der Nutzer, dass er im Namen einer
            gewerblichen Organisation handelt und zur Vertretung berechtigt ist.
          </p>
        </Section>

        {/* §4 */}
        <Section id="registrierung" title="§ 4 Registrierung & Nutzerkonto">
          <p>
            Jeder Nutzer darf nur ein Konto pro Agentur erstellen. Die Zugangsdaten
            sind vertraulich zu behandeln und dürfen nicht an Dritte weitergegeben werden.
          </p>
          <p>
            Der Nutzer ist für alle Aktivitäten unter seinem Konto verantwortlich und
            hat uns bei Verdacht auf unbefugten Zugriff unverzüglich zu informieren.
          </p>
        </Section>

        {/* §5 */}
        <Section id="preise" title="§ 5 Preise & Abrechnung">
          <p>
            Die Nutzung der Plattform erfolgt auf Basis von Abonnement-Plänen (Subscriptions).
            Es stehen verschiedene Pläne mit unterschiedlichem Funktionsumfang und monatlichem
            KI-Budget (Credits) zur Verfügung.
          </p>
          <p>
            Die aktuellen Preise und Plandetails sind auf der{" "}
            <Link href="/pricing" className="text-indigo-600 hover:text-indigo-500 transition-colors">
              Preisseite
            </Link>{" "}
            der Plattform einsehbar. Alle Preise verstehen sich als Endpreise
            (Kleinunternehmer gemäß §&thinsp;19 UStG, keine Umsatzsteuer).
          </p>
          <p>
            Die Zahlungsabwicklung erfolgt über <strong>Stripe</strong>. Zahlungsdaten
            werden ausschließlich von Stripe verarbeitet und erreichen unsere Server nicht.
          </p>
          <p>
            Abonnements verlängern sich automatisch um den jeweiligen Abrechnungszeitraum,
            sofern sie nicht vor Ablauf gekündigt werden. Die Kündigung ist jederzeit zum
            Ende des laufenden Abrechnungszeitraums möglich.
          </p>
          <p>
            Informationen zum Widerrufsrecht und zur Erstattung von Credits finden Sie in
            unserer{" "}
            <Link href="/widerruf" className="text-indigo-600 hover:text-indigo-500 transition-colors">
              Widerrufsbelehrung &amp; Erstattungsrichtlinie
            </Link>
            .
          </p>
        </Section>

        {/* §6 */}
        <Section id="pflichten" title="§ 6 Mitwirkungspflichten des Nutzers">
          <p>Der Nutzer ist verpflichtet:</p>
          <ul className="list-disc pl-5 space-y-1">
            <li>Korrekte und vollständige Angaben bei der Registrierung zu machen</li>
            <li>API-Zugangsdaten (insbesondere Meta-Tokens) vertraulich zu behandeln</li>
            <li>KI-generierte Inhalte vor Veröffentlichung auf Richtigkeit und Rechtskonformität zu prüfen</li>
            <li>Die Plattform nicht für rechtswidrige Zwecke zu nutzen</li>
            <li>Keine Inhalte hochzuladen, die gegen geltendes Recht verstoßen</li>
          </ul>
        </Section>

        {/* §7 */}
        <Section id="nutzung" title="§ 7 Zulässige & verbotene Nutzung">
          <p>
            Die Plattform darf ausschließlich für die vorgesehenen Zwecke
            (Social-Media-Werbung und -Management) genutzt werden.
          </p>
          <p><strong>Verboten sind insbesondere:</strong></p>
          <ul className="list-disc pl-5 space-y-1">
            <li>Automatisierter Zugriff (Scraping, Bots) auf die Plattform</li>
            <li>Reverse Engineering der KI-Modelle oder Algorithmen</li>
            <li>Nutzung zur Erstellung rechtswidriger, diskriminierender oder irreführender Werbeinhalte</li>
            <li>Weiterverkauf des Zugangs oder der generierten Inhalte als eigenständigen KI-Service</li>
            <li>Umgehung technischer Sicherheitsmaßnahmen</li>
          </ul>
        </Section>

        {/* §8 */}
        <Section id="verfuegbarkeit" title="§ 8 Verfügbarkeit">
          <p>
            Wir bemühen uns um eine möglichst hohe Verfügbarkeit der Plattform,
            können jedoch keine ununterbrochene Erreichbarkeit garantieren.
            Insbesondere bei Wartungsarbeiten, Updates oder höherer Gewalt
            kann es zu Einschränkungen kommen.
          </p>
          <p>
            Die Verfügbarkeit von Drittanbieter-APIs (insbesondere Meta, KI-Dienste)
            liegt außerhalb unserer Kontrolle.
          </p>
        </Section>

        {/* §9 */}
        <Section id="haftung" title="§ 9 Haftung">
          <p>
            Wir haften unbeschränkt für Schäden aus der Verletzung des Lebens,
            des Körpers oder der Gesundheit sowie bei Vorsatz und grober Fahrlässigkeit.
          </p>
          <p>
            Bei leichter Fahrlässigkeit haften wir nur bei Verletzung wesentlicher
            Vertragspflichten (Kardinalpflichten), begrenzt auf den vorhersehbaren,
            vertragstypischen Schaden.
          </p>
          <p>
            <strong>Ausschluss:</strong> Für die inhaltliche Richtigkeit, Rechtskonformität
            oder Wirksamkeit KI-generierter Inhalte übernehmen wir keine Haftung.
            Der Nutzer ist für die Prüfung und Freigabe aller veröffentlichten
            Inhalte selbst verantwortlich.
          </p>
        </Section>

        {/* §10 */}
        <Section id="freistellung" title="§ 10 Freistellung">
          <p>
            Der Nutzer stellt uns von sämtlichen Ansprüchen Dritter frei, die aus
            einer rechtswidrigen Nutzung der Plattform oder einer Verletzung dieser
            AGB durch den Nutzer entstehen. Dies umfasst auch angemessene Kosten
            der Rechtsverteidigung.
          </p>
        </Section>

        {/* §11 */}
        <Section id="ki-nutzung" title="§ 11 KI-generierte Inhalte">
          <p>
            Zovany setzt künstliche Intelligenz (KI) zur Generierung von Texten, Bildern,
            Strategien und Analysen ein. Dabei gilt:
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li>
              KI-generierte Inhalte sind <strong>Vorschläge</strong> und keine finalen,
              geprüften Werke. Der Nutzer ist für die inhaltliche Prüfung, rechtliche
              Zulässigkeit und Freigabe aller Inhalte vor Veröffentlichung allein verantwortlich.
            </li>
            <li>
              Zovany übernimmt keine Gewähr für die sachliche Richtigkeit, Vollständigkeit
              oder Rechtskonformität KI-generierter Inhalte.
            </li>
            <li>
              Die KI-Dienste werden zentral von der Plattform bereitgestellt. Der Nutzer
              benötigt keine eigenen API-Schlüssel für KI-Funktionen.
            </li>
            <li>
              An externe KI-Dienste ohne Auftragsverarbeitungsvertrag werden ausschließlich
              anonymisierte und abstrahierte Daten übermittelt. Eine technische Schutzschicht
              entfernt automatisch personenbezogene Daten vor der Übermittlung.
            </li>
          </ul>
        </Section>

        {/* §11a */}
        <Section id="nutzungsrechte-materialien" title="§ 11a Nutzungsrechte an hochgeladenen Materialien">
          <p>
            Nutzer können im Rahmen der Plattformnutzung Materialien wie Logos, Bilder und
            Dokumente hochladen, die in KI-gestützte Analysen, Strategien und
            Werbematerialien integriert werden. Dabei gilt:
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li>
              Der Nutzer sichert zu, dass er über <strong>alle erforderlichen Nutzungsrechte</strong> an
              den hochgeladenen Materialien verfügt — insbesondere Urheber-, Marken- und
              Persönlichkeitsrechte — und berechtigt ist, diese Rechte an Dritte (einschließlich
              Zovany und dessen technische Dienstleister) zur vertragsgemäßen Nutzung zu übertragen.
            </li>
            <li>
              Der Nutzer räumt Zovany ein <strong>einfaches, nicht-exklusives Nutzungsrecht</strong> an den
              hochgeladenen Materialien ein, das auf die vertraglich vereinbarten Zwecke beschränkt
              ist: KI-Analyse, Strategie-Erstellung, Creative-Generierung und Werbeanzeigen-Deployment.
            </li>
            <li>
              Das eingeräumte Nutzungsrecht <strong>erlischt automatisch</strong> mit der Löschung des
              betreffenden Kundenprofils oder bei Kündigung des Nutzungsvertrags.
            </li>
            <li>
              Der Nutzer <strong>stellt Zovany von sämtlichen Ansprüchen Dritter frei</strong>, die
              aus einer Verletzung von Rechten Dritter an den hochgeladenen Materialien entstehen.
              Dies umfasst auch angemessene Kosten der Rechtsverteidigung.
            </li>
            <li>
              Die Bestätigung der Nutzungsrechte wird mit Zeitstempel protokolliert.
            </li>
          </ul>
        </Section>

        {/* §12 */}
        <Section id="auftragsverarbeitung" title="§ 12 Auftragsverarbeitung (AVV)">
          <p>
            Soweit Zovany im Auftrag des Nutzers personenbezogene Daten von dessen
            Endkunden verarbeitet, handelt Zovany als Auftragsverarbeiter im Sinne
            von Art.&thinsp;28 DSGVO.
          </p>
          <p>
            Mit der Nutzung der Plattform kommt ein Auftragsverarbeitungsvertrag (AVV)
            zwischen dem Nutzer (Verantwortlicher) und Zovany (Auftragsverarbeiter)
            zustande. Die Details der Auftragsverarbeitung ergeben sich aus unserer{" "}
            <Link href="/datenschutz" className="text-indigo-600 hover:text-indigo-500 transition-colors">
              Datenschutzerklärung
            </Link>
            .
          </p>
          <p>
            Der Nutzer bleibt als Verantwortlicher dafür zuständig, die Rechtsgrundlagen
            für die Verarbeitung der Daten seiner Endkunden sicherzustellen.
          </p>
        </Section>

        {/* §12b */}
        <Section id="plattformstatistiken" title="§ 12b Anonymisierte Plattformstatistiken">
          <p>
            Zovany erstellt aggregierte, anonymisierte Statistiken über die Nutzung der
            Plattform (z.&thinsp;B. Gesamtanzahl erstellter Creatives, Kampagnen oder
            durchschnittliche Anzeigenleistung als Plattform-Gesamtwerte).
          </p>
          <p>
            Diese Statistiken enthalten <strong>keine personenbezogenen Daten</strong> und
            lassen <strong>keinen Rückschluss</strong> auf einzelne Agenturen, Nutzer oder
            Endkunden zu. Agenturnamen, Nutzernamen, E-Mail-Adressen oder sonstige
            identifizierende Merkmale werden nicht in die Statistiken aufgenommen.
          </p>
          <p>
            Zovany ist berechtigt, diese anonymisierten Gesamtstatistiken zur Darstellung
            der Plattform-Leistungsfähigkeit zu verwenden — beispielsweise auf der
            eigenen Webseite, in Präsentationen oder in Marketingmaterialien
            (z.&thinsp;B.&nbsp;&bdquo;Über 10.000 Creatives erstellt&ldquo; oder
            &bdquo;Durchschnittlicher ROAS von 2,5x&ldquo;).
          </p>
          <p>
            Weitere Informationen finden Sie in Abschnitt&nbsp;14 unserer{" "}
            <Link href="/datenschutz#plattformstatistiken" className="text-indigo-600 hover:text-indigo-500 transition-colors">
              Datenschutzerklärung
            </Link>
            .
          </p>
        </Section>

        {/* §13 */}
        <Section id="kuendigung" title="§ 13 Kündigung & Kontolöschung">
          <p>
            Der Nutzer kann sein Konto und das Abonnement jederzeit zum Ende des laufenden
            Abrechnungszeitraums kündigen. Die Kündigung ist über die Kontoeinstellungen
            oder per E-Mail an{" "}
            <a href="mailto:info@example.invalid" className="text-indigo-600 hover:text-indigo-500 transition-colors">
              info@example.invalid
            </a>{" "}
            möglich.
          </p>
          <p>
            Nach Kontolöschung werden alle personenbezogenen Daten innerhalb von 30 Tagen
            endgültig aus allen Systemen entfernt. Der Nutzer kann vor der Löschung einen
            vollständigen Datenexport durchführen.
          </p>
          <p>
            Wir behalten uns das Recht vor, den Zugang zur Plattform bei schwerwiegenden
            Verstößen gegen diese AGB fristlos zu sperren.
          </p>
        </Section>

        {/* §14 */}
        <Section id="aenderungen" title="§ 14 Änderungen der Leistungen & AGB">
          <p>
            Wir behalten uns vor, diese AGB und den Funktionsumfang der Plattform
            jederzeit zu ändern. Über wesentliche Änderungen informieren wir
            registrierte Nutzer per E-Mail mindestens 14 Tage im Voraus.
          </p>
          <p>
            Widerspricht der Nutzer den Änderungen nicht innerhalb von 14 Tagen
            nach Zugang der Mitteilung, gelten die geänderten AGB als angenommen.
            Auf diese Folge wird in der Änderungsmitteilung gesondert hingewiesen.
          </p>
        </Section>

        {/* §15 */}
        <Section id="datenschutz-hinweis" title="§ 15 Datenschutz">
          <p>
            Informationen zur Verarbeitung personenbezogener Daten finden Sie in
            unserer{" "}
            <Link href="/datenschutz" className="text-indigo-600 hover:text-indigo-500 transition-colors">
              Datenschutzerklärung
            </Link>
            .
          </p>
        </Section>

        {/* §16 */}
        <Section id="schlussbestimmungen" title="§ 16 Schlussbestimmungen">
          <p>
            Es gilt das Recht der Bundesrepublik Deutschland unter Ausschluss des
            UN-Kaufrechts.
          </p>
          <p>
            Sollten einzelne Bestimmungen dieser AGB unwirksam sein, bleibt die
            Wirksamkeit der übrigen Bestimmungen unberührt.
          </p>
          <p>
            Gerichtsstand ist, soweit gesetzlich zulässig, Musterstadt.
          </p>
        </Section>
      </div>
    </article>
  );
}
