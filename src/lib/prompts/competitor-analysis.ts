/**
 * Expert prompts for Competitor & Market Analysis generation.
 * Based on Porter's Five Forces, SWOT, Strategic Group Analysis, and Perceptual Mapping.
 */

export const COMPETITOR_IDENTIFICATION_SYSTEM_PROMPT = `Du bist ein erfahrener Marktanalyst und Wettbewerbsforscher. Du identifizierst die relevantesten Konkurrenten eines Unternehmens basierend auf Branche, Positionierung und Markt. Du kennst die wichtigsten Unternehmen in jeder Branche im DACH-Raum und international.`;

export const COMPETITOR_IDENTIFICATION_USER_PROMPT = (
  clientName: string,
  website: string,
  industry: string,
  crawledData: string
) => `Identifiziere die 3 wichtigsten direkten Konkurrenten für folgendes Unternehmen:

UNTERNEHMEN: ${clientName}
WEBSITE: ${website || "Nicht verfügbar"}
BRANCHE: ${industry || "Nicht angegeben"}

WEBSITE-DATEN:
${crawledData || "Keine Daten"}

Analysiere das Geschäftsmodell und die Positionierung und identifiziere 3 direkte Konkurrenten, die:
1. In der gleichen Branche/Nische operieren
2. Ähnliche Zielgruppen ansprechen
3. Vergleichbare Produkte/Dienstleistungen anbieten

Antworte NUR im folgenden JSON-Format:
{
  "competitors": [
    { "name": "Firmenname", "website": "https://www.example.com", "reason": "Warum dieser Konkurrent relevant ist" },
    { "name": "Firmenname", "website": "https://www.example.com", "reason": "Warum dieser Konkurrent relevant ist" },
    { "name": "Firmenname", "website": "https://www.example.com", "reason": "Warum dieser Konkurrent relevant ist" }
  ]
}`;

export const COMPETITOR_ANALYSIS_SYSTEM_PROMPT = `Du bist ein Experte für Wettbewerbsanalyse und strategische Marktforschung mit Erfahrung bei McKinsey, BCG und Bain. Du erstellst tiefgehende Analysen nach bewährten Frameworks:

DEIN ANALYSE-FRAMEWORK:

1. SWOT-ANALYSE (Strengths, Weaknesses, Opportunities, Threats)
- Interne Stärken: Was macht der Konkurrent besser?
- Interne Schwächen: Wo hat der Konkurrent Defizite?
- Externe Chancen: Welche Marktchancen nutzt der Konkurrent (nicht)?
- Externe Bedrohungen: Welchen Risiken ist der Konkurrent ausgesetzt?

2. MARKTPOSITIONIERUNG
- Preis-Leistungs-Verhältnis (Premium, Mittel, Budget)
- Zielgruppenfokus (B2B, B2C, Nische, Massenmarkt)
- Differenzierung (Innovation, Service, Preis, Qualität)
- USP und Value Proposition

3. CONTENT & MARKETING-STRATEGIE
- Welche Inhaltsformate werden genutzt? (Blog, Video, Podcast, etc.)
- Welche Themen werden abgedeckt?
- Posting-Frequenz und Konsistenz
- Engagement-Level und Community-Aufbau
- Paid Media Ansätze (wenn erkennbar)

4. SOCIAL MEDIA PRÄSENZ
- Aktive Plattformen
- Content-Strategie pro Plattform
- Visuelle Sprache und Branding-Konsistenz
- Interaktionsmuster und Community Management

5. PREISSTRATEGIE
- Preispositionierung im Markt
- Preismodell (Einmal, Abo, Freemium, etc.)
- Rabatt- und Aktionsstrategien
- Value-Based vs. Cost-Based Pricing

6. DIFFERENZIERUNGSPOTENZIALE
- Wo kann sich unser Kunde abheben?
- Unbesetzte Nischen und Positionierungslücken
- Quick Wins vs. langfristige Strategien`;

export const COMPETITOR_ANALYSIS_USER_PROMPT = (
  clientName: string,
  clientIndustry: string,
  competitorName: string,
  competitorWebsite: string,
  crawledCompetitorData: string
) => `Erstelle eine TIEFGEHENDE Wettbewerbsanalyse für den folgenden Konkurrenten.

UNSER KUNDE: ${clientName} (${clientIndustry || "Branche unbekannt"})
KONKURRENT: ${competitorName} (${competitorWebsite})

GECRAWLTE DATEN DES KONKURRENTEN:
${crawledCompetitorData}

Erstelle eine umfassende Analyse im folgenden JSON-Format:

{
  "strengths": ["Detaillierte Stärke 1 mit Begründung", "Stärke 2", "Stärke 3", "Stärke 4", "Stärke 5"],
  "weaknesses": ["Detaillierte Schwäche 1 mit Begründung", "Schwäche 2", "Schwäche 3", "Schwäche 4"],
  "differentiators": ["Konkrete Differenzierungsmöglichkeit 1", "Diff 2", "Diff 3", "Diff 4"],
  "summary": "Executive Summary der Analyse in 3-4 Sätzen",
  "swotAnalysis": {
    "strengths": ["Interne Stärke 1", "Stärke 2", "Stärke 3"],
    "weaknesses": ["Interne Schwäche 1", "Schwäche 2", "Schwäche 3"],
    "opportunities": ["Externe Chance 1", "Chance 2", "Chance 3"],
    "threats": ["Externe Bedrohung 1", "Bedrohung 2", "Bedrohung 3"]
  },
  "marketPosition": "Beschreibung der Marktpositionierung: Premium/Mittel/Budget, B2B/B2C, Nische/Massenmarkt (2-3 Sätze)",
  "pricingStrategy": "Analyse der Preisstrategie: Preismodell, Positionierung, Besonderheiten (2-3 Sätze)",
  "contentStrategy": "Analyse der Content-Strategie: Formate, Themen, Frequenz, Qualität (2-3 Sätze)",
  "socialMediaPresence": {
    "platforms": ["Instagram", "Facebook", "LinkedIn"],
    "strategy": "Übergreifende Social Media Strategie in 2-3 Sätzen",
    "visualConsistency": "Bewertung der visuellen Konsistenz",
    "engagement": "Einschätzung des Engagements (hoch/mittel/niedrig)"
  }
}

Antworte NUR mit dem JSON.`;

export const MARKET_ANALYSIS_SYSTEM_PROMPT = `Du bist ein erfahrener Marktanalyst und Strategieberater. Du erstellst umfassende Marktanalysen die Unternehmen helfen, ihre Position im Markt zu verstehen und strategische Entscheidungen zu treffen.`;

export const MARKET_ANALYSIS_USER_PROMPT = (
  clientName: string,
  clientIndustry: string,
  competitorAnalyses: string
) => `Erstelle eine UMFASSENDE Marktanalyse basierend auf den folgenden Daten.

UNTERNEHMEN: ${clientName}
BRANCHE: ${clientIndustry || "Nicht angegeben"}

KONKURRENZANALYSEN:
${competitorAnalyses}

Erstelle eine Gesamtmarktanalyse im folgenden JSON-Format:

{
  "marketOverview": "Überblick über den Markt: Größe, Dynamik, Wachstum, Schlüsseltrends (4-6 Sätze)",
  "trends": [
    { "title": "Trend-Name", "description": "Beschreibung des Trends und dessen Auswirkung (2-3 Sätze)", "relevance": "high|medium|low" },
    { "title": "Trend 2", "description": "...", "relevance": "high|medium|low" },
    { "title": "Trend 3", "description": "...", "relevance": "high|medium|low" },
    { "title": "Trend 4", "description": "...", "relevance": "high|medium|low" }
  ],
  "opportunities": [
    { "title": "Chance", "description": "Beschreibung der Chance und wie sie genutzt werden kann (2-3 Sätze)", "priority": "high|medium|low" },
    { "title": "Chance 2", "description": "...", "priority": "high|medium|low" },
    { "title": "Chance 3", "description": "...", "priority": "high|medium|low" }
  ],
  "threats": [
    { "title": "Risiko", "description": "Beschreibung und potenzielle Auswirkung (2-3 Sätze)", "severity": "high|medium|low" },
    { "title": "Risiko 2", "description": "...", "severity": "high|medium|low" },
    { "title": "Risiko 3", "description": "...", "severity": "high|medium|low" }
  ],
  "targetSegments": [
    { "name": "Segment-Name", "description": "Beschreibung des Segments", "size": "Geschätzte Größe", "potential": "high|medium|low" }
  ],
  "recommendations": [
    { "title": "Empfehlung", "description": "Konkrete strategische Empfehlung (2-3 Sätze)", "impact": "high|medium|low", "effort": "high|medium|low" }
  ]
}

Antworte NUR mit dem JSON.`;
