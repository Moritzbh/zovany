/**
 * Provider catalog used by the BYOK panel + onboarding.
 *
 * Single source of truth for: which providers exist, which are mandatory
 * for the DEMO plan, and the human-readable labels / help links.
 */

export type ProviderId = 'GEMINI_API' | 'VERTEX_AI' | 'NANOBANANA' | 'OPENAI' | 'ANTHROPIC' | 'KNIGHTVISION';

export const AiProvider: Record<ProviderId, ProviderId> = {
  GEMINI_API: 'GEMINI_API',
  VERTEX_AI: 'VERTEX_AI',
  NANOBANANA: 'NANOBANANA',
  OPENAI: 'OPENAI',
  ANTHROPIC: 'ANTHROPIC',
  KNIGHTVISION: 'KNIGHTVISION',
};

/**
 * 'Required' means: DEMO plan cannot run a creative generation without one
 * of these. For text-AI either GEMINI_API or VERTEX_AI satisfies the need —
 * the panel handles that 'either-or' logic in its UI.
 */
export const REQUIRED_PROVIDERS: ProviderId[] = ['GEMINI_API', 'NANOBANANA'];

export interface ProviderMeta {
  label: string;
  inputLabel: string;
  placeholder: string;
  helpDescription: string;
  helpUrl?: string;
  /** Step-by-step guide for first-time users who don't have a key yet. */
  setupSteps: ReadonlyArray<{ text: string; link?: { href: string; label: string } }>;
  /** True when getting a key likely requires a paid account / billing. */
  requiresBilling?: boolean;
}

export const PROVIDER_META: Record<ProviderId, ProviderMeta> = {
  GEMINI_API: {
    label: 'Google Gemini (API)',
    inputLabel: 'Gemini-API-Schlüssel',
    placeholder: 'AQ.Ab… oder AIza…',
    helpDescription:
      'Gemini-API-Schlüssel von Google AI Studio. Kostenloses Kontingent reicht zum Testen.',
    helpUrl: 'https://aistudio.google.com/app/apikey',
    setupSteps: [
      { text: 'Google AI Studio öffnen und mit deinem Google-Konto einloggen (kostenloses Konto reicht).', link: { href: 'https://aistudio.google.com/app/apikey', label: 'aistudio.google.com/app/apikey' } },
      { text: `Auf "Create API key" klicken.` },
      { text: `Ein Projekt auswählen oder ein neues erstellen lassen (Default-Projekt geht auch).` },
      { text: `Den angezeigten Schlüssel vollständig kopieren. Neue Schlüssel beginnen mit AQ.Ab, ältere mit AIza. Beide funktionieren, Google stellt gerade auf das neue Format um.` },
      { text: `Hier in das Feld einfügen und auf "Verbindung testen" oder direkt "Speichern" klicken.` },
    ],
  },
  VERTEX_AI: {
    label: 'Google Vertex AI',
    inputLabel: 'Service-Account-JSON',
    placeholder: '',
    helpDescription:
      'Service-Account-JSON deines Google-Cloud-Projekts. Etwas aufwändiger als Gemini-API direkt — nur nötig, wenn du Vertex bereits nutzt.',
    helpUrl: 'https://cloud.google.com/iam/docs/keys-create-delete',
    setupSteps: [
      { text: 'Google Cloud Console öffnen und ein Projekt erstellen oder auswählen.', link: { href: 'https://console.cloud.google.com', label: 'console.cloud.google.com' } },
      { text: 'Vertex AI API für das Projekt aktivieren.', link: { href: 'https://console.cloud.google.com/apis/library/aiplatform.googleapis.com', label: 'Vertex AI API aktivieren' } },
      { text: `IAM & Admin → Service Accounts → "Create Service Account" — als Rolle "Vertex AI User" zuweisen.` },
      { text: `Beim erstellten Service-Account: "Keys" → "Add Key" → "JSON" — die JSON-Datei herunterladen.` },
      { text: `Inhalt der JSON-Datei (komplett) hier ins Feld einfügen.` },
      { text: `Projekt-ID unten angeben — findest du oben in der Cloud Console oder im JSON unter "project_id".` },
      { text: 'Region (Default europe-west3 für DSGVO-konforme EU-Verarbeitung) belassen oder anpassen.' },
    ],
  },
  NANOBANANA: {
    label: 'NanoBanana (Bildgenerierung)',
    inputLabel: 'NanoBanana-API-Schlüssel',
    placeholder: 'nb_…',
    helpDescription:
      'NanoBanana-API-Schlüssel aus dem NanoBanana-Dashboard. Wird für die Ad-Bilder verwendet.',
    helpUrl: 'https://nanobananaapi.ai/de/api-key',
    requiresBilling: true,
    setupSteps: [
      { text: 'NanoBanana API-Key-Seite öffnen und Account erstellen (kostenpflichtig — pay-as-you-go).', link: { href: 'https://nanobananaapi.ai/de/api-key', label: 'nanobananaapi.ai/de/api-key' } },
      { text: 'Falls noch kein Konto: registrieren und Guthaben aufladen.' },
      { text: 'API-Key kopieren.' },
      { text: 'Hier einfügen — Test-Button verifiziert sofort, ob der Key akzeptiert wird.' },
    ],
  },
  OPENAI: {
    label: 'OpenAI (optional)',
    inputLabel: 'OpenAI-API-Schlüssel',
    placeholder: 'sk-…',
    helpDescription:
      'Optional. Aktuell als Alternative für Text-Generation reserviert — derzeit ohne aktive Nutzung in der Demo.',
    helpUrl: 'https://platform.openai.com/api-keys',
    requiresBilling: true,
    setupSteps: [
      { text: 'OpenAI Platform öffnen und mit deinem Konto einloggen.', link: { href: 'https://platform.openai.com/api-keys', label: 'platform.openai.com/api-keys' } },
      { text: 'Falls noch kein Konto: registrieren — kostenpflichtig nach Free-Trial.' },
      { text: `Auf "Create new secret key" klicken.` },
      { text: 'Den angezeigten Schlüssel sofort kopieren — er beginnt mit sk-.' },
      { text: 'Hier einfügen. Wichtig: in OpenAI mind. 5 USD Guthaben aufladen, sonst 429 bei Tests.' },
    ],
  },
  ANTHROPIC: {
    label: 'Anthropic (Claude)',
    inputLabel: 'Anthropic-API-Schlüssel',
    placeholder: 'sk-ant-…',
    helpDescription:
      'Anthropic-API-Schlüssel aus der Anthropic Console. Claude erstellt das Markenprofil, wertet den Morgenbrief aus und formuliert die Vorschläge. Ohne eigenen Schlüssel läuft die Auswertung über den Plattformschlüssel (nicht im Demo-Plan).',
    helpUrl: 'https://console.anthropic.com/settings/keys',
    requiresBilling: true,
    setupSteps: [
      { text: 'Anthropic Console öffnen und mit deinem Konto einloggen.', link: { href: 'https://console.anthropic.com/settings/keys', label: 'console.anthropic.com/settings/keys' } },
      { text: 'Falls noch kein Konto: registrieren und unter Billing Guthaben aufladen (pay-as-you-go).' },
      { text: `Auf "Create Key" klicken und dem Schlüssel einen Namen geben, zum Beispiel Zovany.` },
      { text: 'Den angezeigten Schlüssel sofort vollständig kopieren, er beginnt mit sk-ant- und wird nur einmal angezeigt.' },
      { text: `Hier einfügen und auf "Verbindung testen" oder direkt "Speichern" klicken.` },
    ],
  },
  KNIGHTVISION: {
    label: 'KnightVision',
    inputLabel: 'KnightVision-Partner-Schlüssel',
    placeholder: 'kv_partner_…',
    helpDescription:
      'Partner-Schlüssel von KnightVision. Damit macht Zovany aus einem Vorschlag ein Video (Startbild plus Bewegung) und analysiert Anzeigen von Wettbewerbern aus der Ad Library. Abgerechnet wird in KnightVision-Credits auf deinem Konto.',
    helpUrl: 'https://knightvision.tech/docs/api',
    requiresBilling: true,
    setupSteps: [
      { text: 'Bei KnightVision einloggen und den Partner-Zugang öffnen.', link: { href: 'https://knightvision.tech/docs/api', label: 'knightvision.tech/docs/api' } },
      { text: 'Einen Partner-Schlüssel erzeugen. Er beginnt mit kv_.' },
      { text: 'Im Partner-Dashboard Credits aufladen. Eine Anzeigenanalyse kostet derzeit 55 Credits (50 plus 10 % Partneraufschlag), Videos je nach Modell und Länge. Zovany zeigt den Preis vor jedem Auftrag.' },
      { text: `Hier einfügen und auf "Verbindung testen" klicken. Der Test ist kostenlos.` },
    ],
  },
};

export interface StoredCredential {
  provider: ProviderId;
  isActive: boolean;
  projectId: string | null;
  location: string | null;
  lastUsedAt: string | null;
  lastTestedAt: string | null;
  lastTestResult: string | null;
  lastTestError: string | null;
  updatedAt: string;
}
