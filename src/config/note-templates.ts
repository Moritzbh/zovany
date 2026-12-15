export type NoteContext = "ANALYSIS" | "STRATEGY" | "CREATIVES" | "REPORTING";

export interface NoteTemplate {
  key: string;
  label: string;
  prompt: string;
  context: NoteContext;
}

export const NOTE_TEMPLATES: NoteTemplate[] = [
  // Analysis
  {
    key: "brand_summary",
    label: "Zusammenfassung der Markenanalyse",
    context: "ANALYSIS",
    prompt: "Fasse die wichtigsten Erkenntnisse der Markenanalyse zusammen. Erkläre dem Kunden, welche Markenwerte, Positionierung und Tonalität identifiziert wurden und warum diese für die Werbestrategie relevant sind. Halte die Notiz auf 3-5 kurze Absätze.",
  },
  {
    key: "styleguide_rationale",
    label: "Begründung der Styleguide-Entscheidungen",
    context: "ANALYSIS",
    prompt: "Erkläre dem Kunden die Entscheidungen im Styleguide: Warum wurden bestimmte Farben, Schriften und Bildsprache gewählt? Wie spiegeln diese die Markenidentität wider? Schreibe verständlich für Nicht-Designer.",
  },
  {
    key: "competitor_recommendations",
    label: "Empfehlungen basierend auf Wettbewerbsanalyse",
    context: "ANALYSIS",
    prompt: "Erstelle eine Notiz mit den wichtigsten Erkenntnissen aus der Wettbewerbsanalyse. Welche Chancen ergeben sich? Wo kann sich der Kunde differenzieren? Formuliere konkrete Empfehlungen.",
  },
  // Strategy
  {
    key: "strategic_rationale",
    label: "Strategische Begründung",
    context: "STRATEGY",
    prompt: "Erkläre dem Kunden die strategischen Entscheidungen: Warum wurde dieses Ziel, diese Plattformen und diese Budget-Verteilung gewählt? Referenziere konkrete Markt- und Wettbewerbsdaten aus der Analyse.",
  },
  {
    key: "budget_recommendation",
    label: "Budget-Empfehlung erklären",
    context: "STRATEGY",
    prompt: "Erstelle eine verständliche Erklärung der Budget-Empfehlung. Warum wird dieses Budget vorgeschlagen? Wie verteilt es sich auf die verschiedenen Kanäle und Phasen? Was kann der Kunde erwarten?",
  },
  {
    key: "audience_insights",
    label: "Zielgruppen-Insights teilen",
    context: "STRATEGY",
    prompt: "Teile die wichtigsten Zielgruppen-Erkenntnisse mit dem Kunden. Wer ist die primäre Zielgruppe? Welche Pain Points und Motivationen wurden identifiziert? Wie beeinflusst das die Werbestrategie?",
  },
  // Creatives
  {
    key: "batch_rationale",
    label: "Creative-Batch Begründung",
    context: "CREATIVES",
    prompt: "Erkläre dem Kunden, warum diese Creatives erstellt wurden. Welche Strategie steckt hinter der Format-Wahl, den Hooks und der Bildsprache? Referenziere aktuelle Trends und Performance-Daten.",
  },
  {
    key: "creative_feedback",
    label: "Feedback zu einzelnem Creative",
    context: "CREATIVES",
    prompt: "Schreibe ein kurzes, konstruktives Feedback zu diesem Creative. Erkläre die strategische Absicht, den gewählten Ansatz und warum das Creative für die Zielgruppe relevant ist.",
  },
  {
    key: "format_explanation",
    label: "Erklärung der Format-Wahl",
    context: "CREATIVES",
    prompt: "Erkläre dem Kunden, warum bestimmte Ad-Formate (Single Image, Carousel, etc.) gewählt wurden. Welche Vorteile bieten sie für das jeweilige Kampagnenziel? Referenziere Best Practices.",
  },
  // Reporting
  {
    key: "weekly_summary",
    label: "Wöchentliche Performance-Zusammenfassung",
    context: "REPORTING",
    prompt: "Erstelle eine verständliche wöchentliche Performance-Zusammenfassung. Welche KPIs haben sich verbessert? Welche Creatives performen am besten? Welche Optimierungen wurden vorgenommen? Schreibe für einen Nicht-Marketer.",
  },
  {
    key: "optimization_recommendations",
    label: "Optimierungsempfehlungen",
    context: "REPORTING",
    prompt: "Erstelle konkrete Optimierungsempfehlungen basierend auf den aktuellen Performance-Daten. Was sollte skaliert werden? Was sollte pausiert werden? Welche Tests werden empfohlen?",
  },
  {
    key: "kpi_explanation",
    label: "Erklärung der KPIs",
    context: "REPORTING",
    prompt: "Erkläre dem Kunden die wichtigsten KPIs (CTR, ROAS, CPA, etc.) in einfacher Sprache. Was bedeuten die Zahlen konkret? Sind die Werte gut oder schlecht im Branchenvergleich?",
  },
];

export function getTemplatesForContext(context: NoteContext): NoteTemplate[] {
  return NOTE_TEMPLATES.filter((t) => t.context === context);
}
