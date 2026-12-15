import type { Metadata } from "next";
import Link from "next/link";
import { GdprRequestForm } from "@/components/legal/gdpr-request-form";

export const metadata: Metadata = {
  title: "Datenschutzerklärung — Zovany",
  description: "Datenschutzerklärung von Zovany — Informationen zur Verarbeitung personenbezogener Daten.",
};

/* ── Helper ── */
function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24">
      <h2 className="text-[16px] font-semibold text-slate-900">{title}</h2>
      <div className="mt-3 space-y-3 text-[14px] leading-relaxed text-slate-600">{children}</div>
    </section>
  );
}

export default function DatenschutzPage() {
  return (
    <article className="legal-content">
      <h1 className="text-[28px] font-bold tracking-tight text-slate-900 sm:text-3xl">
        Datenschutzerklärung
      </h1>
      <p className="mt-2 text-[14px] text-slate-400">Stand: März 2026</p>

      {/* Table of Contents */}
      <nav className="mt-8 rounded-xl border border-slate-100 bg-slate-50/50 p-5">
        <p className="text-[12px] font-semibold uppercase tracking-[0.15em] text-slate-400 mb-3">Inhalt</p>
        <ol className="columns-1 gap-x-8 space-y-1.5 text-[13px] text-slate-600 sm:columns-2">
          {[
            ["verantwortlicher", "Verantwortlicher"],
            ["allgemein", "Allgemeine Hinweise"],
            ["hosting", "Hosting"],
            ["logfiles", "Server-Logfiles"],
            ["registrierung", "Registrierung & Login"],
            ["app-nutzung", "Nutzung der App"],
            ["meta-datenverarbeitung", "Meta-Datenverarbeitung"],
            ["meta-datenloeschung", "Datenlöschung bei Meta-Verbindung"],
            ["meta-token-sicherheit", "Token-Sicherheit (Meta)"],
            ["shopify-datenverarbeitung", "Shopify-Datenverarbeitung"],
            ["klaviyo-datenverarbeitung", "Klaviyo-Datenverarbeitung"],
            ["ki-verarbeitung", "KI-Verarbeitung"],
            ["portal", "White-Label Kundenportal"],
            ["zahlung", "Zahlungsabwicklung"],
            ["email", "E-Mail-Versand & Newsletter"],
            ["plattformstatistiken", "Aggregierte Plattformstatistiken"],
            ["cookies", "Cookies & Speichertechnologien"],
            ["drittanbieter", "Eingesetzte Drittanbieter"],
            ["drittlaender", "Datenübermittlung in Drittländer"],
            ["speicherdauer", "Speicherdauer"],
            ["rechte", "Ihre Rechte"],
            ["widerruf", "Widerruf von Einwilligungen"],
            ["beschwerde", "Beschwerderecht"],
          ].map(([id, label]) => (
            <li key={id}>
              <a href={`#${id}`} className="hover:text-indigo-600 transition-colors">{label}</a>
            </li>
          ))}
        </ol>
      </nav>

      <div className="mt-12 space-y-10">

        {/* 1. Verantwortlicher */}
        <Section id="verantwortlicher" title="1. Verantwortlicher">
          <p>
            Max Mustermann<br />
            Musterstraße 1<br />
            12345 Musterstadt
          </p>
          <p>
            E-Mail:{" "}
            <a href="mailto:info@example.invalid" className="text-indigo-600 hover:text-indigo-500 transition-colors">
              info@example.invalid
            </a>
            <br />
            Telefon: +49 000 0000000
          </p>
        </Section>

        {/* 2. Allgemeine Hinweise */}
        <Section id="allgemein" title="2. Allgemeine Hinweise zur Datenverarbeitung">
          <p>
            Wir verarbeiten personenbezogene Daten nur, soweit dies zur Bereitstellung
            unserer Dienste erforderlich ist oder Sie in die Verarbeitung eingewilligt haben.
            Die Verarbeitung erfolgt stets im Einklang mit der Datenschutz-Grundverordnung
            (DSGVO) und dem Bundesdatenschutzgesetz (BDSG).
          </p>
          <p>
            <strong>Rechtsgrundlagen:</strong> Art.&thinsp;6 Abs.&thinsp;1 lit.&thinsp;a DSGVO
            (Einwilligung), Art.&thinsp;6 Abs.&thinsp;1 lit.&thinsp;b DSGVO (Vertragserfüllung),
            Art.&thinsp;6 Abs.&thinsp;1 lit.&thinsp;f DSGVO (berechtigte Interessen).
          </p>
        </Section>

        {/* 3. Hosting */}
        <Section id="hosting" title="3. Hosting">
          <p>
            Diese Website und die Anwendung werden bei <strong>Vercel Inc.</strong> (San Francisco, USA) gehostet.
            Beim Besuch unserer Seiten werden automatisch Informationen in Server-Logfiles gespeichert,
            die Ihr Browser übermittelt.
          </p>
          <p>
            Unsere Datenbank wird bei <strong>Neon</strong> betrieben, mit Serverstandort in der
            EU (Frankfurt, Deutschland).
          </p>
          <p>Rechtsgrundlage: Art.&thinsp;6 Abs.&thinsp;1 lit.&thinsp;f DSGVO (berechtigtes Interesse an der stabilen Bereitstellung).</p>
          <p>
            Mit beiden Anbietern bestehen Auftragsverarbeitungsverträge (AVV/DPA).
            Die Datenübermittlung an Vercel (USA) erfolgt auf Grundlage des EU-US Data Privacy Framework.
          </p>
        </Section>

        {/* 4. Server-Logfiles */}
        <Section id="logfiles" title="4. Server-Logfiles">
          <p>Der Hosting-Provider erhebt folgende Daten in Server-Logfiles:</p>
          <ul className="list-disc pl-5 space-y-1">
            <li>Angeforderte Seite / Datei</li>
            <li>Browsertyp und -version</li>
            <li>Verwendetes Betriebssystem</li>
            <li>Referrer URL</li>
            <li>IP-Adresse des zugreifenden Rechners (ggf. anonymisiert)</li>
            <li>Datum und Uhrzeit der Serveranfrage</li>
          </ul>
          <p>Diese Daten werden nicht mit anderen Datenquellen zusammengeführt.</p>
          <p>Rechtsgrundlage: Art.&thinsp;6 Abs.&thinsp;1 lit.&thinsp;f DSGVO.</p>
        </Section>

        {/* 5. Registrierung & Login */}
        <Section id="registrierung" title="5. Registrierung & Login">
          <p>
            Bei der Registrierung erheben wir folgende Daten:
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li>E-Mail-Adresse</li>
            <li>Name</li>
            <li>Passwort (wird ausschließlich als bcrypt-Hash mit 12 Salt-Rounds gespeichert)</li>
            <li>Agenturname</li>
          </ul>
          <p>
            Die Authentifizierung erfolgt über NextAuth.js mit JWT-basiertem Session-Management.
            Passwörter werden zu keinem Zeitpunkt im Klartext gespeichert oder übertragen.
          </p>
          <p>Rechtsgrundlage: Art.&thinsp;6 Abs.&thinsp;1 lit.&thinsp;b DSGVO (Vertragserfüllung).</p>
        </Section>

        {/* 6. Nutzung der App */}
        <Section id="app-nutzung" title="6. Nutzung der App">
          <p>
            Im Rahmen der Nutzung unserer Plattform verarbeiten wir:
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li>Kundendaten (Firmenname, Website, Branche, Zielgruppen)</li>
            <li>Markendaten (Styleguides, Farben, Fonts, Dokumente)</li>
            <li>Kampagnendaten (Strategien, Creatives, Texte, Bilder)</li>
            <li>Performance-Daten (über die Meta Marketing API abgerufene Kennzahlen)</li>
            <li>Nutzungsdaten (KI-Credit-Verbrauch, Aktionslog)</li>
          </ul>
          <p>
            Diese Daten werden zur Erbringung der vertraglich vereinbarten Leistungen
            verarbeitet und in unserer EU-Datenbank gespeichert.
          </p>
          <p>Rechtsgrundlage: Art.&thinsp;6 Abs.&thinsp;1 lit.&thinsp;b DSGVO.</p>
        </Section>

        {/* 7. Meta-Datenverarbeitung */}
        <Section id="meta-datenverarbeitung" title="7. Meta-Datenverarbeitung">
          <p>
            Wenn Nutzer ihr Meta-Konto mit Zovany verbinden, greifen wir über die
            Meta Marketing API auf folgende Daten zu:
          </p>

          <p className="font-semibold text-slate-700 mt-4">Lesezugriff (ads_read):</p>
          <ul className="list-disc pl-5 space-y-1">
            <li><strong>Ad-Account-Metadaten:</strong> Kontoname, Konto-ID, Kontostatus</li>
            <li><strong>Kampagnen-, Ad-Set- und Ad-Metadaten:</strong> Namen, Status, Ziele, Budgets</li>
            <li><strong>Performance-Metriken:</strong> Impressionen, Klicks, Ausgaben, Conversion-Daten, CTR, CPC, CPM, ROAS, Quality Rankings</li>
          </ul>

          <p className="font-semibold text-slate-700 mt-4">Schreibzugriff (ads_management):</p>
          <ul className="list-disc pl-5 space-y-1">
            <li><strong>Kampagnen erstellen:</strong> Erstellung von Kampagnen, Ad Sets und Ads im Auftrag der Agentur</li>
            <li><strong>Kampagnen verwalten:</strong> Pausieren, Aktivieren und Budget-Anpassungen bestehender Kampagnen</li>
            <li><strong>Creatives hochladen:</strong> Upload von Bildern und Zuordnung zu Ad Creatives</li>
          </ul>
          <p>
            Schreibzugriffe erfolgen <strong>ausschließlich auf explizite Anweisung</strong> des
            authentifizierten Agentur-Nutzers. Automatische Kampagnenänderungen erfordern eine
            zusätzliche Freigabe durch den Nutzer im Dashboard.
          </p>

          <p className="font-semibold text-slate-700 mt-4">Verwendungszwecke:</p>
          <ul className="list-disc pl-5 space-y-1">
            <li>Analyse der Kampagnenperformance im Agentur-Dashboard</li>
            <li>KI-basierte Optimierungsvorschläge (z.&thinsp;B. Budget-Anpassungen, Creative-Iterationen)</li>
            <li>Performance-Reporting für Agenturkunden im White-Label-Portal</li>
            <li>Erstellung und Verwaltung von Kampagnen über die Plattform</li>
          </ul>
          <p>
            <strong>Keine Weitergabe an Dritte:</strong> Die über die Meta Marketing API abgerufenen
            oder erstellten Daten werden nicht an Dritte weitergegeben oder verkauft.
          </p>
          <p>
            <strong>Budget-Sicherheit:</strong> Alle Kampagnen unterliegen konfigurierbaren
            Tages- und Monatsbudget-Limits. Vor jedem Kampagnenstart erfolgt eine automatische
            Compliance-Prüfung der Inhalte gegen die Meta-Werberichtlinien.
          </p>
          <p>Rechtsgrundlage: Art.&thinsp;6 Abs.&thinsp;1 lit.&thinsp;a DSGVO (Einwilligung durch OAuth-Verbindung).</p>
        </Section>

        {/* 8. Datenlöschung bei Meta-Verbindung */}
        <Section id="meta-datenloeschung" title="8. Datenlöschung bei Meta-Verbindung">
          <p>
            Nutzer können die Verbindung zu ihrem Meta-Konto jederzeit über die
            Plattform-Einstellungen trennen. Bei einer Trennung gilt:
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li><strong>Access-Tokens</strong> werden sofort und unwiderruflich gelöscht</li>
            <li><strong>Gecachte Account-Daten</strong> (Kontonamen, IDs, Statuswerte) werden innerhalb von 24 Stunden entfernt</li>
            <li><strong>Historische Performance-Daten</strong> können auf Anfrage gemäß Art.&thinsp;17 DSGVO (Recht auf Löschung) gelöscht werden</li>
          </ul>
          <p>
            Darüber hinaus unterstützt Zovany den{" "}
            <strong>Meta Data Deletion Request Callback</strong>. Meta kann bei Bedarf eine
            automatisierte Löschanfrage an unsere Plattform senden, woraufhin alle mit dem
            betreffenden Nutzer verknüpften Meta-Daten automatisch entfernt werden.
          </p>
          <p>
            Nutzer können die vollständige Löschung ihrer Meta-bezogenen Daten auch über
            unser DSGVO-Anfrageformular (siehe unten) oder per E-Mail an{" "}
            <a href="mailto:info@example.invalid" className="text-indigo-600 hover:text-indigo-500 transition-colors">
              info@example.invalid
            </a>
            {" "}beantragen.
          </p>
        </Section>

        {/* 9. Token-Sicherheit (Meta) */}
        <Section id="meta-token-sicherheit" title="9. Token-Sicherheit (Meta)">
          <p>
            Die Sicherheit der bei der Meta-Verbindung verwendeten Zugriffstokens hat
            für uns höchste Priorität:
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li><strong>Verschlüsselung:</strong> Alle Meta-Access-Tokens werden mit AES-256-GCM verschlüsselt gespeichert</li>
            <li><strong>Serverseitige Speicherung:</strong> Tokens werden ausschließlich serverseitig verarbeitet und gespeichert</li>
            <li><strong>Kein Frontend-Zugriff:</strong> Tokens werden zu keinem Zeitpunkt an den Browser oder das Frontend übertragen</li>
            <li><strong>Kein Logging:</strong> Tokens werden nicht in Logdateien oder Fehlerprotokollen gespeichert</li>
            <li><strong>Vollständige Löschung:</strong> Bei Trennung der Meta-Verbindung werden Tokens sofort und endgültig gelöscht (kein Soft-Delete)</li>
          </ul>
          <p>
            Die gesamte Kommunikation mit der Meta Marketing API erfolgt ausschließlich über HTTPS.
          </p>
        </Section>

        {/* 9a. Shopify-Datenverarbeitung */}
        <Section id="shopify-datenverarbeitung" title="9a. Shopify-Datenverarbeitung">
          <p>
            Wenn Sie Ihren Shopify-Shop über die Zovany-Shopify-App oder einen Admin-API-Zugriffstoken mit Zovany verbinden,
            liest Zovany über die Shopify Admin API folgende Daten, um den Tagesreport und die Profitabilität je Werbekanal
            zu berechnen: Bestellungen (Bestellnummer, Zeitpunkt, Beträge, Zahlungs- und Versandstatus, Positionen),
            Erstattungen und Stornierungen, die Herkunft der Bestellung (Referrer, UTM-Parameter, Landingpage), die
            Notiz-Attribute der Bestellung, aus denen nur UTM-Parameter übernommen werden, sowie das Kennzeichen Neu- oder
            Bestandskunde. Sitzungsstatistiken werden nur aggregiert gelesen.
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li><strong>Keine Personendaten:</strong> Namen, E-Mail-Adressen, Telefonnummern und Adressen von Endkunden werden weder gespeichert noch angezeigt.</li>
            <li><strong>Gespeichert werden</strong> nur Bestellnummern, Beträge, Zeitpunkte, Status und Herkunft je Bestellung als Teil der Tagesreports.</li>
            <li><strong>Zugriffstokens</strong> werden AES-256-GCM-verschlüsselt und ausschließlich serverseitig gespeichert; Tokens der Shopify-App laufen nach einer Stunde ab und werden per Refresh-Token erneuert.</li>
            <li><strong>Webhooks</strong> (Bestellungen, Erstattungen, Deinstallation sowie die Shopify-Compliance-Themen customers/data_request, customers/redact und shop/redact) werden per HMAC-Signatur geprüft.</li>
            <li><strong>Löschung:</strong> Bei Deinstallation der App oder Trennung der Verbindung wird der Zugriffstoken sofort gelöscht. Bei einer shop/redact-Anfrage von Shopify werden alle zu diesem Shop gespeicherten Daten einschließlich der Shopify-Tagesreports gelöscht.</li>
          </ul>
          <p>
            Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO (Vertragserfüllung gegenüber dem Zovany-Kunden). Zovany
            verarbeitet diese Daten im Auftrag des jeweiligen Shop-Betreibers bzw. der beauftragten Agentur.
          </p>
        </Section>

        {/* 9b. Klaviyo-Datenverarbeitung */}
        <Section id="klaviyo-datenverarbeitung" title="9b. Klaviyo-Datenverarbeitung (Tagesreport)">
          <p>
            Wenn Sie Klaviyo mit einem privaten API-Schlüssel mit Zovany verbinden, ruft Zovany über die Klaviyo API die
            Kauf-Ereignisse („Placed Order“) des jeweiligen Tages ab, um Käufe der richtigen Werbeanzeige zuzuordnen.
            Klaviyo liefert dabei das vollständige Ereignis einschließlich personenbezogener Daten der Endkunden wie Name,
            E-Mail-Adresse, Telefonnummer, Anschrift und IP-Adresse. Zovany übernimmt daraus ausschließlich die
            Bestellnummer und die UTM-Parameter der Bestellung und verwirft alle übrigen Angaben unmittelbar.
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li><strong>Keine Personendaten:</strong> Namen, E-Mail-Adressen, Telefonnummern, Anschriften und IP-Adressen von Endkunden werden weder gespeichert noch angezeigt noch protokolliert.</li>
            <li><strong>Gespeichert werden</strong> nur die daraus abgeleitete Zuordnung einer Bestellung zu einer Meta-Anzeige als Teil der Tagesreports, nicht die UTM-Parameter selbst.</li>
            <li><strong>API-Schlüssel</strong> werden AES-256-GCM-verschlüsselt und ausschließlich serverseitig gespeichert. Zovany nimmt nur Schlüssel an, die Metriken und Events lesen dürfen, und lehnt Schlüssel mit Leserechten auf Profile oder Listen ab.</li>
            <li><strong>Zugriffsprotokoll:</strong> Jeder Abruf wird mit Zeitpunkt, Kunde, Tag und Anzahl der gelesenen Ereignisse protokolliert.</li>
            <li><strong>Löschung:</strong> Bei Trennung der Verbindung wird der Schlüssel sofort und endgültig gelöscht.</li>
          </ul>
          <p>
            Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO (Vertragserfüllung gegenüber dem Zovany-Kunden). Zovany
            verarbeitet diese Daten im Auftrag des jeweiligen Shop-Betreibers bzw. der beauftragten Agentur. Die
            Kommunikation mit der Klaviyo API erfolgt ausschließlich über HTTPS.
          </p>
        </Section>

        {/* 10. KI-Verarbeitung */}
        <Section id="ki-verarbeitung" title="10. KI-Verarbeitung">
          <p>
            Zovany nutzt KI-Dienste zur Generierung von Texten, Bildern, Strategien und Analysen.
            Dabei werden aufgabenbezogene Daten (z.&thinsp;B. Markenkontext, Zielgruppen) an folgende
            Anbieter übermittelt:
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li>
              <strong>Google Vertex AI</strong> (Google Cloud, EU-Region Frankfurt / europe-west3) — Textgenerierung.
              Die Verarbeitung erfolgt ausschließlich auf EU-Servern. Google verwendet im Rahmen von
              Vertex AI keine Kundendaten zum Training eigener Modelle (Google Cloud Data Processing Addendum).
              Mit Google Cloud besteht ein Auftragsverarbeitungsvertrag (DPA).
            </li>
            <li>
              <strong>Manus AI</strong> — KI-gestützte Analyse und Recherche.
              An diesen Dienst werden <strong>keine personenbezogenen Daten</strong> übermittelt.
              Eine technische Schutzschicht (PII-Sanitizer) entfernt automatisch alle personenbezogenen
              Daten (E-Mail-Adressen, Telefonnummern, Adressen, Namen, IDs) aus den Anfragen, bevor
              diese den Dienst erreichen. Bei Erkennung nicht-entfernbarer personenbezogener Daten
              wird die Anfrage blockiert.
            </li>
            <li>
              <strong>Nano Banana API</strong> — Bildgenerierung.
              An diesen Dienst werden ausschließlich abstrakte Bildbeschreibungen übermittelt.
              Der gleiche PII-Sanitizer wie bei Manus AI stellt sicher, dass <strong>keine
              personenbezogenen Daten</strong> enthalten sind.
            </li>
          </ul>
          <p>
            <strong>Grundsatz:</strong> Nur Google Vertex AI (EU-Verarbeitung, DPA vorhanden) darf
            personenbezogene oder Rohdaten verarbeiten. Alle anderen externen KI-Dienste erhalten
            ausschließlich anonymisierte und abstrahierte Daten.
          </p>
          <p>Rechtsgrundlage: Art.&thinsp;6 Abs.&thinsp;1 lit.&thinsp;b DSGVO.</p>
        </Section>

        {/* 11. Portal */}
        <Section id="portal" title="11. White-Label Kundenportal">
          <p>
            Endkunden Ihrer Agentur können über ein White-Label-Portal auf freigegebene
            Inhalte zugreifen. Dabei werden verarbeitet:
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li>E-Mail-Adresse</li>
            <li>Passwort (bcrypt-gehasht)</li>
            <li>Portal-Session-Cookie (httpOnly, secure, 7 Tage)</li>
          </ul>
          <p>Rechtsgrundlage: Art.&thinsp;6 Abs.&thinsp;1 lit.&thinsp;b DSGVO.</p>
        </Section>

        {/* 12. Zahlungsabwicklung */}
        <Section id="zahlung" title="12. Zahlungsabwicklung">
          <p>
            Für die Zahlungsabwicklung nutzen wir <strong>Stripe Inc.</strong> (USA).
            Zahlungsdaten (Kreditkartennummer etc.) werden ausschließlich von Stripe
            verarbeitet und erreichen unsere Server nicht.
          </p>
          <p>
            Wir übermitteln an Stripe lediglich Ihre E-Mail-Adresse und den Rechnungsbetrag.
            Mit Stripe besteht ein Auftragsverarbeitungsvertrag (DPA). Die Datenübermittlung
            erfolgt auf Grundlage des EU-US Data Privacy Framework.
          </p>
          <p>Rechtsgrundlage: Art.&thinsp;6 Abs.&thinsp;1 lit.&thinsp;b DSGVO.</p>
        </Section>

        {/* 13. E-Mail-Versand & Newsletter */}
        <Section id="email" title="13. E-Mail-Versand & Newsletter">
          <p>
            Für den Versand von Transaktions-E-Mails (z.&thinsp;B. E-Mail-Verifizierung, Passwort-Reset)
            und Newslettern nutzen wir <strong>Resend</strong> (Resend Inc.) mit Serverstandort in der
            EU (Ireland, eu-west-1).
          </p>
          <p>
            <strong>Newsletter:</strong> Der Versand erfolgt ausschließlich nach vorheriger Einwilligung
            im Double-Opt-In-Verfahren. Sie erhalten zunächst eine Bestätigungs-E-Mail mit einem
            Verifizierungslink. Erst nach Klick auf diesen Link wird Ihre E-Mail-Adresse in unseren
            Verteiler aufgenommen.
          </p>
          <p>
            Jede Marketing-E-Mail enthält einen Abmeldelink. Sie können Ihre Einwilligung jederzeit
            mit Wirkung für die Zukunft widerrufen.
          </p>
          <p>
            An Resend übermitteln wir ausschließlich E-Mail-Adresse und Vorname (sofern angegeben).
            Mit Resend besteht ein Auftragsverarbeitungsvertrag (DPA).
          </p>
          <p>
            Rechtsgrundlage: Art.&thinsp;6 Abs.&thinsp;1 lit.&thinsp;a DSGVO (Einwilligung) für Newsletter,
            Art.&thinsp;6 Abs.&thinsp;1 lit.&thinsp;b DSGVO (Vertragserfüllung) für Transaktions-E-Mails.
          </p>
        </Section>

        {/* 14. Aggregierte Plattformstatistiken */}
        <Section id="plattformstatistiken" title="14. Aggregierte Plattformstatistiken">
          <p>
            Zur Qualitätssicherung und Weiterentwicklung unserer Plattform erstellen wir
            <strong> aggregierte, anonymisierte Statistiken</strong> über die Nutzung unserer
            Dienste. Diese Statistiken können folgende Kennzahlen umfassen:
          </p>
          <ul className="list-disc pl-5 space-y-1 text-slate-600">
            <li>Gesamtanzahl registrierter Agenturen, Kunden und Nutzer</li>
            <li>Anzahl erstellter Creatives, Strategien und Kampagnen</li>
            <li>Aggregierte Anzeigenleistung (Impressionen, Klicks, Conversions — als Plattform-Gesamtwerte)</li>
            <li>Aggregierte KI-Nutzung (Operationen, verarbeitete Tokens, generierte Bilder)</li>
            <li>Verteilung der Abonnement-Pläne</li>
            <li>Monatliche Wachstumstrends (ausschließlich als Gesamtzahlen)</li>
          </ul>
          <p>
            <strong>Keine personenbezogenen Daten:</strong> Sämtliche Statistiken werden ausschließlich
            als Summen, Durchschnitte oder Verteilungen erhoben. Es werden dabei <strong>keine
            Agenturnamen, Nutzernamen, E-Mail-Adressen oder sonstige personenbezogene Daten</strong> in
            die Statistiken aufgenommen. Eine Zuordnung einzelner Statistikwerte zu bestimmten Agenturen
            oder Nutzern ist nicht möglich.
          </p>
          <p>
            <strong>Verwendungszweck:</strong> Die anonymisierten Gesamtstatistiken können zur
            Darstellung der Plattform-Leistungsfähigkeit auf unserer Webseite, in
            Marketingmaterialien oder gegenüber Investoren verwendet werden. Es werden
            dabei ausschließlich Gesamtzahlen ohne jeglichen Bezug zu einzelnen Nutzern
            oder Agenturen veröffentlicht (z.&thinsp;B.&nbsp;&bdquo;Über 500 Creatives erstellt&ldquo;).
          </p>
          <p>
            Rechtsgrundlage: Art.&thinsp;6 Abs.&thinsp;1 lit.&thinsp;f DSGVO (berechtigtes Interesse an
            der Qualitätssicherung und Weiterentwicklung der Plattform). Ihr Recht auf Widerspruch
            nach Art.&thinsp;21 DSGVO bleibt unberührt.
          </p>
        </Section>

        {/* 15. Cookies */}
        <Section id="cookies" title="15. Cookies & Speichertechnologien">
          <p>
            Wir verwenden ausschließlich <strong>technisch notwendige</strong> Cookies und
            Speichertechnologien:
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-[13px] border-collapse">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="py-2 pr-4 text-left font-semibold text-slate-700">Technologie</th>
                  <th className="py-2 pr-4 text-left font-semibold text-slate-700">Zweck</th>
                  <th className="py-2 text-left font-semibold text-slate-700">Laufzeit</th>
                </tr>
              </thead>
              <tbody className="text-slate-600">
                <tr className="border-b border-slate-100">
                  <td className="py-2 pr-4">Session-Cookie</td>
                  <td className="py-2 pr-4">Login-Session (NextAuth)</td>
                  <td className="py-2">Session</td>
                </tr>
                <tr className="border-b border-slate-100">
                  <td className="py-2 pr-4">Portal-Cookie</td>
                  <td className="py-2 pr-4">Portal-Login-Session</td>
                  <td className="py-2">7 Tage</td>
                </tr>
                <tr className="border-b border-slate-100">
                  <td className="py-2 pr-4">localStorage</td>
                  <td className="py-2 pr-4">UI-Einstellung (Intro-Dialog)</td>
                  <td className="py-2">Permanent</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4">Cookie-Consent</td>
                  <td className="py-2 pr-4">Speicherung Ihrer Cookie-Entscheidung</td>
                  <td className="py-2">365 Tage</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p>
            Es werden derzeit <strong>keine</strong> Analyse-, Tracking- oder Marketing-Cookies eingesetzt.
          </p>
          <p>
            Weitere Informationen finden Sie in unserer{" "}
            <Link href="/cookies" className="text-indigo-600 hover:text-indigo-500 transition-colors">
              Cookie-Richtlinie
            </Link>
            .
          </p>
        </Section>

        {/* 15. Drittanbieter */}
        <Section id="drittanbieter" title="16. Eingesetzte Drittanbieter / Auftragsverarbeiter">
          <div className="overflow-x-auto">
            <table className="w-full text-[13px] border-collapse">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="py-2 pr-4 text-left font-semibold text-slate-700">Anbieter</th>
                  <th className="py-2 pr-4 text-left font-semibold text-slate-700">Zweck</th>
                  <th className="py-2 text-left font-semibold text-slate-700">Standort</th>
                </tr>
              </thead>
              <tbody className="text-slate-600">
                <tr className="border-b border-slate-100">
                  <td className="py-2 pr-4">Vercel Inc.</td>
                  <td className="py-2 pr-4">Hosting, CDN, Edge Functions</td>
                  <td className="py-2">USA</td>
                </tr>
                <tr className="border-b border-slate-100">
                  <td className="py-2 pr-4">Neon Inc.</td>
                  <td className="py-2 pr-4">PostgreSQL-Datenbank</td>
                  <td className="py-2">EU (Frankfurt)</td>
                </tr>
                <tr className="border-b border-slate-100">
                  <td className="py-2 pr-4">Google Cloud (Vertex AI)</td>
                  <td className="py-2 pr-4">KI-Textgenerierung</td>
                  <td className="py-2">EU (Frankfurt)</td>
                </tr>
                <tr className="border-b border-slate-100">
                  <td className="py-2 pr-4">Manus AI</td>
                  <td className="py-2 pr-4">KI-Analyse & Recherche (nur anonymisierte Daten)</td>
                  <td className="py-2">USA</td>
                </tr>
                <tr className="border-b border-slate-100">
                  <td className="py-2 pr-4">Nano Banana</td>
                  <td className="py-2 pr-4">KI-Bildgenerierung (nur anonymisierte Daten)</td>
                  <td className="py-2">USA</td>
                </tr>
                <tr className="border-b border-slate-100">
                  <td className="py-2 pr-4">Meta Platforms Inc.</td>
                  <td className="py-2 pr-4">Kampagnen-Management (Meta Marketing API)</td>
                  <td className="py-2">USA</td>
                </tr>
                <tr className="border-b border-slate-100">
                  <td className="py-2 pr-4">Stripe Inc.</td>
                  <td className="py-2 pr-4">Zahlungsabwicklung</td>
                  <td className="py-2">USA / EU</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4">Resend Inc.</td>
                  <td className="py-2 pr-4">E-Mail-Versand</td>
                  <td className="py-2">EU (Ireland)</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-2">
            <strong>Google Fonts:</strong> Schriftarten werden über Next.js lokal eingebunden
            und nicht von Google-Servern geladen. Es findet keine Datenübertragung an Google
            im Rahmen der Schriftart-Einbindung statt.
          </p>
        </Section>

        {/* 16. Drittländer */}
        <Section id="drittlaender" title="17. Datenübermittlung in Drittländer">
          <p>
            Einige unserer Dienstleister haben ihren Sitz in den USA (Vercel, Meta, Stripe).
            Die Datenübermittlung erfolgt auf Grundlage des EU-US Data Privacy Framework
            bzw. Standardvertragsklauseln (SCCs) gemäß Art.&thinsp;46 Abs.&thinsp;2 lit.&thinsp;c DSGVO.
          </p>
          <p>
            Die KI-Textgenerierung über <strong>Google Vertex AI</strong> erfolgt ausschließlich
            auf EU-Servern (Frankfurt, europe-west3). Es findet keine Datenübermittlung
            personenbezogener Daten in Drittländer für diesen Dienst statt.
          </p>
          <p>
            An <strong>Manus AI</strong> und <strong>Nano Banana</strong> werden ausschließlich
            anonymisierte und abstrahierte Daten übermittelt. Ein technischer PII-Sanitizer
            stellt sicher, dass keine personenbezogenen Daten diese Dienste erreichen.
          </p>
          <p>
            Der E-Mail-Versand über <strong>Resend</strong> erfolgt innerhalb der EU (Ireland, eu-west-1).
          </p>
        </Section>

        {/* 17. Speicherdauer */}
        <Section id="speicherdauer" title="18. Speicherdauer">
          <p>
            Personenbezogene Daten werden gelöscht, sobald der Zweck der Speicherung entfällt.
            Im Einzelnen:
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li><strong>Kontodaten:</strong> Bis zur Löschung des Kontos. Nach Löschung: 30 Tage Soft-Delete-Frist, danach endgültige Entfernung aus allen Systemen.</li>
            <li><strong>Kundendaten:</strong> Bis zur Löschung durch den Agentur-Nutzer oder mit Account-Löschung</li>
            <li><strong>Newsletter-Daten:</strong> Bis zum Widerruf der Einwilligung (Abmeldung)</li>
            <li><strong>Server-Logfiles:</strong> Gemäß Hosting-Provider-Richtlinie (max. 30 Tage)</li>
            <li><strong>Zahlungsdaten:</strong> Gemäß gesetzlicher Aufbewahrungspflichten (6–10 Jahre)</li>
            <li><strong>Meta-Verbindungsdaten:</strong> Access-Tokens werden bei Trennung sofort gelöscht. Gecachte Account-Daten innerhalb von 24 Stunden. Historische Performance-Daten auf Anfrage (Art.&thinsp;17 DSGVO).</li>
            <li><strong>KI-Verarbeitungen:</strong> Keine persistente Speicherung bei den KI-Anbietern (Echtzeit-Verarbeitung)</li>
          </ul>
        </Section>

        {/* 18. Rechte */}
        <Section id="rechte" title="19. Ihre Rechte">
          <p>Sie haben folgende Rechte bezüglich Ihrer personenbezogenen Daten:</p>
          <ul className="list-disc pl-5 space-y-1">
            <li><strong>Auskunft</strong> (Art.&thinsp;15 DSGVO) — Welche Daten wir über Sie speichern</li>
            <li><strong>Berichtigung</strong> (Art.&thinsp;16 DSGVO) — Korrektur unrichtiger Daten</li>
            <li><strong>Löschung</strong> (Art.&thinsp;17 DSGVO) — Löschung Ihrer Daten</li>
            <li><strong>Einschränkung</strong> (Art.&thinsp;18 DSGVO) — Einschränkung der Verarbeitung</li>
            <li><strong>Datenübertragbarkeit</strong> (Art.&thinsp;20 DSGVO) — Export Ihrer Daten</li>
            <li><strong>Widerspruch</strong> (Art.&thinsp;21 DSGVO) — Widerspruch gegen Verarbeitung</li>
          </ul>
          <p>
            <strong>Self-Service:</strong> Als registrierter Nutzer können Sie Ihre Rechte auf Löschung und
            Datenübertragbarkeit direkt über Ihre{" "}
            <Link href="/settings?tab=data" className="text-indigo-600 hover:text-indigo-500 transition-colors">
              Kontoeinstellungen
            </Link>{" "}
            ausüben. Dort finden Sie Funktionen zum vollständigen Datenexport (JSON) sowie
            zur Kontolöschung. Bei einer Kontolöschung werden alle personenbezogenen Daten
            innerhalb von 30 Tagen endgültig aus unseren Systemen entfernt.
          </p>
          <p>
            Für alle weiteren Anfragen können Sie das folgende Formular nutzen oder sich
            direkt an{" "}
            <a href="mailto:info@example.invalid" className="text-indigo-600 hover:text-indigo-500 transition-colors">
              info@example.invalid
            </a>
            {" "}wenden.
          </p>
          <GdprRequestForm />
        </Section>

        {/* 19. Widerruf */}
        <Section id="widerruf" title="20. Widerruf von Einwilligungen">
          <p>
            Sofern die Datenverarbeitung auf Ihrer Einwilligung beruht, können Sie diese
            jederzeit mit Wirkung für die Zukunft widerrufen. Die Rechtmäßigkeit der
            bis zum Widerruf erfolgten Verarbeitung bleibt davon unberührt.
          </p>
          <p>
            Ihren Widerruf können Sie formlos an{" "}
            <a href="mailto:info@example.invalid" className="text-indigo-600 hover:text-indigo-500 transition-colors">
              info@example.invalid
            </a>
            {" "}richten.
          </p>
        </Section>

        {/* 21. Beschwerde */}
        <Section id="beschwerde" title="21. Beschwerderecht bei einer Aufsichtsbehörde">
          <p>
            Sie haben das Recht, sich bei einer Datenschutz-Aufsichtsbehörde über unsere
            Verarbeitung personenbezogener Daten zu beschweren.
          </p>
          <p>
            Die für uns zuständige Aufsichtsbehörde ist:
          </p>
          <p>
            Die Landesbeauftragte für den Datenschutz Niedersachsen<br />
            Prinzenstraße 5<br />
            30159 Hannover<br />
            <a
              href="https://www.lfd.niedersachsen.de"
              target="_blank"
              rel="noopener noreferrer"
              className="text-indigo-600 hover:text-indigo-500 transition-colors"
            >
              www.lfd.niedersachsen.de
            </a>
          </p>
        </Section>
      </div>
    </article>
  );
}
