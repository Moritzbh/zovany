/**
 * Zentrale Workflow-Step-Konfiguration (Single Source of Truth)
 *
 * Diese Datei definiert alle Schritte des Zovany-Workflows.
 * Wird sowohl von der UI (workflow-help.tsx) als auch als Referenz
 * für den Brain-Orchestrator genutzt.
 *
 * Wenn sich der Workflow ändert → nur hier anpassen → UI aktualisiert sich automatisch.
 */

export type WorkflowPhase = "understand" | "create" | "optimize";

export interface WorkflowStep {
  id: string;
  number: string;
  title: string;
  iconName: string;
  color: string;
  description: string;
  details: string[];
  timing: string;
  timingType: "once" | "regular" | "continuous";
  phase: WorkflowPhase;
  brainActions: string[];
}

export interface WorkflowPhaseConfig {
  id: WorkflowPhase;
  label: string;
  subtitle: string;
  gradient: string;
}

export const workflowPhases: WorkflowPhaseConfig[] = [
  {
    id: "understand",
    label: "Verstehen",
    subtitle: "Markt, Marke & Wettbewerb analysieren",
    gradient: "from-indigo-500 to-purple-500",
  },
  {
    id: "create",
    label: "Erstellen & Schalten",
    subtitle: "Creatives produzieren und live schalten",
    gradient: "from-emerald-500 to-cyan-500",
  },
  {
    id: "optimize",
    label: "Optimieren & Lernen",
    subtitle: "Performance messen und kontinuierlich verbessern",
    gradient: "from-amber-500 to-rose-500",
  },
];

export const workflowSteps: WorkflowStep[] = [
  // ── Phase: Verstehen ──────────────────────────────────────
  {
    id: "website-analysis",
    number: "01",
    title: "Website-Analyse & Brand Styleguide",
    iconName: "Globe",
    color: "#6366F1",
    description:
      "Die Plattform crawlt die Website des Kunden und erstellt automatisch einen vollständigen Brand Styleguide als interaktives HTML-Dokument.",
    details: [
      "Farbpalette, Typografie und visuelle Identität werden erkannt",
      "Tonalität, Markenwerte und Positionierung werden analysiert",
      "Hochgeladene Kundendokumente werden semantisch komprimiert und ins Client Brain gespeichert",
      "Kundenlogo wird als Base64 direkt im Styleguide eingebettet",
      "Styleguide als PDF exportierbar (Puppeteer-basiert)",
      "Styleguide steht im White-Label Client Portal zur Verfügung",
    ],
    timing: "Einmalig beim Onboarding + automatische Aktualisierung alle 14 Tage",
    timingType: "regular",
    phase: "understand",
    brainActions: ["REFRESH_WEBSITE"],
  },
  {
    id: "competitor-analysis",
    number: "02",
    title: "Wettbewerbsanalyse",
    iconName: "Search",
    color: "#8B5CF6",
    description:
      "Relevante Wettbewerber werden automatisch identifiziert und tiefgehend analysiert.",
    details: [
      "Wettbewerber werden anhand der Branche und Positionierung ermittelt",
      "SWOT-Analyse für jeden Wettbewerber",
      "Social-Media-Strategien der Konkurrenz werden ausgewertet",
      "Differenzierungspotenziale werden aufgezeigt",
      "Analyse wird im Client Brain gespeichert und bei Strategieentwicklung genutzt",
    ],
    timing: "Einmalig beim Onboarding",
    timingType: "once",
    phase: "understand",
    brainActions: [],
  },
  {
    id: "trend-research",
    number: "03",
    title: "Markt- & Trendrecherche",
    iconName: "TrendingUp",
    color: "#EC4899",
    description:
      "Aktuelle Branchentrends, virale Hooks und relevante News werden in Echtzeit recherchiert.",
    details: [
      "Branchenspezifische Trends und Entwicklungen",
      "Virale Hook-Formate die aktuell funktionieren",
      "Relevante Nachrichten mit Werbe-Potenzial",
      "Performance-Daten vergangener Kampagnen fließen in die Recherche ein",
      "Ergebnisse werden im Client Brain für spätere Kreativ-Erstellung genutzt",
    ],
    timing: "Automatisch vor jeder Creative-Erstellung (mind. alle 3 Tage)",
    timingType: "regular",
    phase: "understand",
    brainActions: ["TREND_RESEARCH"],
  },
  {
    id: "strategy",
    number: "04",
    title: "Meta Ads Strategie",
    iconName: "Target",
    color: "#F59E0B",
    description:
      "Basierend auf allen gesammelten Daten wird eine professionelle Meta Ads Strategie als interaktives HTML-Dokument erstellt.",
    details: [
      "Zielgruppenanalyse mit detaillierten Personas",
      "Kanalstrategie (welche Plattformen, welche Formate)",
      "Content-Kalender mit optimalen Posting-Zeiten",
      "Budget-Allokation nach Funnel-Stufen (TOFU/MOFU/BOFU)",
      "KPI-Definition und Erfolgskriterien",
      "Kundenlogo wird direkt in die Strategie eingebettet",
      "Strategie als PDF exportierbar und im Client Portal verfügbar",
    ],
    timing: "Einmalig, wird bei Bedarf automatisch angepasst",
    timingType: "once",
    phase: "understand",
    brainActions: [],
  },

  // ── Phase: Erstellen & Schalten ───────────────────────────
  {
    id: "creative-generation",
    number: "05",
    title: "Creative-Erstellung",
    iconName: "Palette",
    color: "#10B981",
    description:
      "Komplette Werbemittel werden erstellt — automatisch per KI oder manuell über den Upload-Dialog mit Brain-Unterstützung.",
    details: [
      "KI-Creatives: Aktuelle Trends und Hooks werden automatisch einbezogen",
      "Manueller Upload: 2-Schritt-Dialog mit Datei-Vorschau und Ad-Details",
      "Client Brain generiert Vorschläge für Headline, Text, CTA und Funnel-Stufe",
      "Alle Meta-Felder werden erfasst: Headline, Primary Text, Description, CTA, Website-URL, Display-Link",
      "Zeichenzähler mit Meta-Limits (Headline: 40, Text: 125 empfohlen)",
      "Jedes Creative bekommt eine testbare Hypothese zugewiesen",
      "Funnel-Stufe (TOFU/MOFU/BOFU) wird intelligent empfohlen",
    ],
    timing: "Automatisch wenn neue Creatives benötigt werden + manuell jederzeit",
    timingType: "regular",
    phase: "create",
    brainActions: ["GENERATE_CREATIVES"],
  },
  {
    id: "image-generation",
    number: "06",
    title: "Bild-Generierung",
    iconName: "Image",
    color: "#06B6D4",
    description:
      "Basierend auf den Creative-Briefs werden passende Werbebilder generiert — oder manuell hochgeladen.",
    details: [
      "KI-Bilder werden im Markenstil des Kunden erstellt (NanoBanana)",
      "Format-spezifisch (Feed, Story, Reel, Carousel)",
      "Farbpalette und Bildsprache aus dem Styleguide",
      "Manuelle Bilder und Videos per Drag & Drop mit Vorschau",
      "Unterstützte Formate: PNG, JPG, WebP (bis 10 MB), MP4, MOV, WebM (bis 100 MB)",
    ],
    timing: "Automatisch nach Creative-Erstellung",
    timingType: "regular",
    phase: "create",
    brainActions: ["GENERATE_CREATIVES"],
  },
  {
    id: "campaign-deployment",
    number: "07",
    title: "Kampagnen-Deployment",
    iconName: "Rocket",
    color: "#EF4444",
    description:
      "Fertige Creatives werden als Kampagnen auf Meta (Facebook/Instagram) deployed — mit allen Ad-Details aus dem Upload.",
    details: [
      "Kampagne, Ad Set und Ad werden automatisch erstellt",
      "Website-URL, Headline, Primary Text und CTA werden direkt an Meta übergeben",
      "Funnel-spezifische Ziel-URLs werden automatisch zugeordnet",
      "Bei E-Commerce werden passende Produktseiten als Ziel verlinkt",
      "Advantage+ Creative Optimization ist standardmäßig deaktiviert (volle Kontrolle)",
      "Budget wird gemäß Strategie verteilt",
      "Bis zu 3 Creatives pro Zyklus werden gleichzeitig deployed",
    ],
    timing: "Automatisch sobald Creatives freigegeben sind",
    timingType: "regular",
    phase: "create",
    brainActions: ["DEPLOY_CAMPAIGN"],
  },

  // ── Phase: Optimieren & Lernen ────────────────────────────
  {
    id: "performance-tracking",
    number: "08",
    title: "Performance-Tracking",
    iconName: "BarChart3",
    color: "#F97316",
    description:
      "Alle Kampagnen-Daten werden automatisch synchronisiert, analysiert und transparent abgerechnet.",
    details: [
      "17+ Metriken werden erfasst (CTR, ROAS, CPA, Hook Rate, etc.)",
      "Kausale Analyse: CPM → Hook Rate → CTR → CVR → ROAS",
      "Creative Fatigue wird erkannt (Frequency > 3.5)",
      "Quality Rankings von Meta werden ausgewertet",
      "Top- und Worst-Performer werden identifiziert",
      "KI-Kosten werden transparent getrackt und pro Kunde aufgeschlüsselt",
      "Credit-System: Jede KI-Operation wird automatisch abgebucht und protokolliert",
    ],
    timing: "Automatisch alle paar Stunden",
    timingType: "continuous",
    phase: "optimize",
    brainActions: ["SYNC_PERFORMANCE"],
  },
  {
    id: "autonomous-optimization",
    number: "09",
    title: "Autonome Optimierung",
    iconName: "Brain",
    color: "#7C3AED",
    description:
      "Der 3-Layer Brain-Orchestrator analysiert eigenständig die Performance und trifft datenbasierte Entscheidungen.",
    details: [
      "3 Intelligence Layers: Global Brain → Industry Brain → Client Brain",
      "Underperformer werden automatisch pausiert",
      "Top-Performer werden skaliert (Budget erhöht)",
      "Ermüdete Ads (Creative Fatigue) werden erkannt und gestoppt",
      "Hypothesen werden nach genügend Datenlage ausgewertet",
      "Jede Entscheidung wird mit Reasoning und Confidence-Score geloggt",
      "Entscheidungen können von der Agentur rückgängig gemacht werden",
      "Brain Chat: Direkte Kommunikation mit dem Client Brain in 6 Modi",
    ],
    timing: "Automatisch bei jedem Analysezyklus (alle 2–24h)",
    timingType: "continuous",
    phase: "optimize",
    brainActions: [
      "AUTO_OPTIMIZE",
      "PAUSE_FATIGUED_ADS",
      "SCALE_TOP_PERFORMERS",
      "EVALUATE_HYPOTHESES",
    ],
  },
  {
    id: "learning-iteration",
    number: "10",
    title: "Lernen & Iteration",
    iconName: "RefreshCw",
    color: "#6366F1",
    description:
      "Alle Erkenntnisse fließen in den nächsten Zyklus ein — das System wird mit jeder Kampagne besser.",
    details: [
      "Gewinner-Muster werden erkannt und bei neuen Creatives repliziert",
      "Verlierer-Muster werden erkannt und künftig vermieden",
      "Globales Wissen aus allen Kunden (anonymisiert) wird ins Global Brain gespeist",
      "Tägliche Standup-Reports fassen Erkenntnisse zusammen",
      "Wöchentliche Insights mit strategischen Empfehlungen",
      "Client Portal: Kunden können Creatives freigeben und Feedback geben",
      "Der Zyklus beginnt automatisch von vorne",
    ],
    timing: "Kontinuierlich, 24/7",
    timingType: "continuous",
    phase: "optimize",
    brainActions: [
      "DAILY_STANDUP",
      "WEEKLY_INSIGHT",
      "AGGREGATE_GLOBAL_BRAIN",
    ],
  },
];

/** Helper: Steps nach Phase gruppiert */
export function getStepsByPhase(phase: WorkflowPhase): WorkflowStep[] {
  return workflowSteps.filter((s) => s.phase === phase);
}
