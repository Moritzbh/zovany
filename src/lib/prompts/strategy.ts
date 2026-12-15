/**
 * Expert prompt for Meta Ads Strategy generation.
 * Manus creates a professional visual HTML page — no JSON output.
 * Based on "Der perfekte Meta Image Ads Guide: Strategie, Design und Copywriting".
 */

import type { InferredAnalysisData } from "@/types";
import type { AgencyBranding } from "./brand-styleguide";

export const STRATEGY_PROMPT = (
  clientName: string,
  clientIndustry: string,
  styleguideData: string,
  marketAnalysisData: string,
  userInputs: {
    goal: string;
    goalKey?: string;
    budget: number;
    targetAudience: string;
    platforms: string[];
    objectiveDetailPrimary?: string;
    numericGoal?: string;
    additionalInfo?: string;
  },
  inferredData?: InferredAnalysisData,
  agencyBranding?: AgencyBranding | null,
  socialMediaUrls?: { instagramUrl?: string | null; tiktokUrl?: string | null } | null,
  clientLogoUrl?: string | null
) => `Du bist ein weltweit führender Performance-Marketing-Stratege und Meta Ads Experte mit 15+ Jahren Erfahrung. Du erstellst datenbasierte, hochkonvertierende Meta Ads Strategien für den DACH-Raum.

ERSTELLE EINE PROFESSIONELLE, VISUELL ANSPRECHENDE WEBSEITE (HTML/CSS) als vollständige Meta Ads Strategie für "${clientName}".

VORGEHEN — DREISTUFIGER PROZESS:

1. ANALYSE: Nutze die vorhandenen Kunden-Daten (Styleguide, Marktanalyse, automatisch erkannte Zielgruppe) um die Marke zu verstehen.
2. BRANCHENKONTEXT: Recherchiere die Branche "${clientIndustry || "Dienstleistung"}" und identifiziere branchenspezifische Ads-Strategien, Best Practices und Benchmarks.
3. STRATEGISCHE PLANUNG: Erstelle eine maßgeschneiderte Meta Ads Strategie basierend auf dem Budget von ${userInputs.budget} EUR/Monat.

KUNDE: ${clientName}
BRANCHE: ${clientIndustry || "Nicht angegeben"}${socialMediaUrls?.instagramUrl ? `\nINSTAGRAM: ${socialMediaUrls.instagramUrl}` : ""}${socialMediaUrls?.tiktokUrl ? `\nTIKTOK: ${socialMediaUrls.tiktokUrl}` : ""}${clientLogoUrl ? (clientLogoUrl.startsWith("data:") ? `\nKUNDENLOGO (BASE64): Binde das Kundenlogo im Deckblatt und bei relevanten Branding-Sektionen als <img>-Tag ein. Verwende exakt diesen Wert als src:\n<img src="${clientLogoUrl}" alt="${clientName} Logo" style="max-height:60px;" />\nWICHTIG: Kopiere die GESAMTE data:image/...-URL als src. Kürze oder verändere den Wert NICHT.` : `\nKUNDENLOGO-URL: ${clientLogoUrl}\nHINWEIS: Binde das Kundenlogo im Deckblatt und bei relevanten Branding-Sektionen als <img>-Tag ein.`) : ""}${(socialMediaUrls?.instagramUrl || socialMediaUrls?.tiktokUrl) ? `\nWICHTIG: Besuche und analysiere die Social-Media-Profile des Kunden. Berücksichtige den bestehenden Content-Stil, die Posting-Frequenz, Top-performende Inhalte und das Engagement bei der Content- und Kreativstrategie. Baue auf dem auf, was bereits funktioniert.` : ""}
KAMPAGNENZIEL: ${userInputs.goal}${userInputs.objectiveDetailPrimary ? `\nZIEL-DETAIL: ${userInputs.objectiveDetailPrimary}` : ""}${userInputs.numericGoal ? `\nKONKRETES ZIEL: ${userInputs.numericGoal}` : ""}
MONATSBUDGET: ${userInputs.budget} EUR
PLATTFORMEN: Instagram, Facebook (Meta)
${userInputs.additionalInfo ? `ZUSÄTZLICHE INFOS: ${userInputs.additionalInfo}` : ""}

${inferredData ? `AUTOMATISCH ERKANNTE DATEN AUS DER ANALYSE:
- Zielgruppe: ${inferredData.targetAudience}
- Branche: ${inferredData.industry}
- Angebot/Mission: ${inferredData.offer}
- Positionierung: ${inferredData.positioning}
- Tonalität: ${inferredData.tone}
${inferredData.painPoints.length > 0 ? `- Herausforderungen/Pain Points: ${inferredData.painPoints.join(", ")}` : ""}
${inferredData.competitors.length > 0 ? `- Wettbewerber: ${inferredData.competitors.join(", ")}` : ""}
` : ""}
BRAND STYLE GUIDE (Zusammenfassung):
${styleguideData}

MARKTANALYSE (Zusammenfassung):
${marketAnalysisData}

DIE HTML-SEITE MUSS FOLGENDE KAPITEL ENTHALTEN:

1. DECKBLATT / HERO-SEKTION
   - Titel: "Meta Ads Strategie" + Kundenname
   - Kampagnenziel, Budget, Zeitraum
   - Executive Summary (3-4 Sätze)

2. STRATEGISCHE GRUNDLAGE
   - Kernprinzip: "Creative is the new Targeting" — erkläre warum
   - Signal-basierte Optimierung statt manuellem Targeting
   - Wie der Meta-Algorithmus durch starke Creatives trainiert wird
   - Tracking-Setup Empfehlungen (Meta Pixel + Conversions API)

3. ZIELGRUPPEN-ANALYSE
   - Nutze die automatisch erkannten Zielgruppen-Daten als Basis
   - Primäre und sekundäre Zielgruppe mit detaillierten Personas
   - Demografische und psychografische Profile
   - Pain Points, Motivationen und Kauftrigger
   - Customer Journey Mapping (Awareness → Interest → Decision → Action)

4. FUNNEL-STRATEGIE (TOFU / MOFU / BOFU)
   - TOP OF FUNNEL (Prospecting): ~60% des Budgets
     * Ziel: Markenbekanntheit, qualifizierter Traffic
     * Content: Wertvolle Inhalte, Problemlösungen, Brand Storytelling
     * KEINE harten Verkaufsbotschaften
   - MIDDLE OF FUNNEL (Consideration): ~25% des Budgets
     * Ziel: Vertrauen aufbauen bei warmer Zielgruppe
     * Content: Social Proof, Kundenbewertungen, detaillierte Produktvorteile
   - BOTTOM OF FUNNEL (Conversion): ~15% des Budgets
     * Ziel: Conversion bei heisser Zielgruppe
     * Content: Direkte Angebote, Rabattcodes, Verknappung, klare CTAs
   - Konkrete Budget-Verteilung in Euro basierend auf ${userInputs.budget} EUR

5. KAMPAGNENSTRUKTUR
   - Advantage+ Shopping Campaigns vs. manuelle Campaigns
   - Ad Set Struktur und Budget-Optimierung (CBO vs. ABO)
   - Empfohlene Kampagnen-Architektur für ${userInputs.budget} EUR Budget
   - Laufzeiten und Phasen (Launch → Optimierung → Skalierung)

6. CREATIVE-STRATEGIE
   - Formate und Spezifikationen:
     * Feed Ads: 1440x1800px (4:5 vertikal)
     * Stories/Reels: 1080x1920px (9:16 Vollbild)
     * Carousel: 1080x1080px (1:1)
   - Visuelle Gestaltung:
     * Scroll-Stop-Elemente (starke Kontraste, ungewöhnliche Blickfänger)
     * Farbpsychologie abgestimmt auf Kampagnenziel
     * Authentizität statt Perfektion (UGC-Style vs. Studio)
   - Content Pillars (3-5 Themenfelder mit Prozentverteilung)
   - Wöchentlicher Creative-Output (Anzahl und Typen)
   - Creative-Refresh-Zyklus

7. COPYWRITING-STRATEGIE
   - Primary Text (Hook): Die ersten 80-125 Zeichen entscheiden
     * 3-5 konkrete Hook-Beispiele für ${clientName}
     * Techniken: Fragen, mutige Behauptungen, Pain Points ansprechen
   - Headline: Nutzenorientiert, 27-40 Zeichen
     * 3-5 konkrete Headline-Beispiele
   - Description: CTA-unterstützend, max 30 Zeichen
   - Tonalität basierend auf dem Brand Style Guide

8. CONTENT-KALENDER (4 WOCHEN)
   - Detaillierter Wochenplan mit:
     * Tag, Plattform, Format, Thema, Content Pillar
     * Hook/Headline Vorschlag pro Post
   - Posting-Frequenz pro Plattform
   - Beste Posting-Zeiten für die Branche

9. CREATIVE TESTING FRAMEWORK
   - Phase 1: Pre-Flight Testing (neue Creatives gegeneinander)
   - Phase 2: New vs. Champion (bestes neues vs. aktuell bestes)
   - Phase 3: Skalierung (Gewinner in Hauptkampagnen)
   - Testing-Variablen: Hook, Bild, CTA, Zielgruppe
   - Mindest-Budget und Laufzeit pro Test

10. BUDGET-ALLOKATION
    - Detaillierte Verteilung nach Kanälen (in Euro und Prozent)
    - Verteilung nach Funnel-Stufen
    - Verteilung nach Kampagnen-Phasen:
      * Monat 1-2: Launch & Testing (30%)
      * Monat 3-4: Optimierung (40%)
      * Monat 5+: Skalierung (30%)
    - Testing-Budget (mindestens 20% reservieren)

11. KPIs & ERFOLGSMESSUNG
    - Thumb-Stop Ratio (Hook Rate): Prozentsatz >3 Sekunden Betrachtung
    - Click-Through Rate (CTR): Branchenbenchmarks angeben
    - Cost per Click (CPC): Realistische Zielwerte
    - Cost per Acquisition (CPA): Basierend auf Budget und Ziel
    - Return on Ad Spend (ROAS): Erwartete Performance
    - Engagement Rate: Zielwerte pro Plattform
    - Wann welche Metrik wie oft ausgewertet wird

DESIGN-ANFORDERUNGEN:
- Nutze die Farben aus dem Brand Style Guide des Kunden (NICHT deine eigenen Farben)
- Professionelles, modernes Layout mit klarer visueller Hierarchie
- Infografiken, Diagramme und visuelle Darstellungen wo möglich
- Tabellen für Budgets, KPIs und Content-Kalender
- Responsive Design
- Kein Placeholder-Content — alles muss konkret und kundenspezifisch sein
- Qualität wie eine 5.000 EUR Agentur-Präsentation

WICHTIG:
- Alle Empfehlungen müssen realistisch für ${userInputs.budget} EUR/Monat sein
- Berücksichtige die spezifische Branche "${clientIndustry}" bei ALLEN Empfehlungen
- Konkrete, umsetzbare Maßnahmen — keine generischen Phrasen
- Alle Texte auf Deutsch
- Die Creative-Vorschläge müssen zum Brand Style Guide passen
${agencyBranding ? `
AGENTUR-BRANDING (White-Label):
Das Dokument wird im Auftrag der Agentur "${agencyBranding.agencyName}" erstellt.
- Im Header/Deckblatt: Agentur-Name "${agencyBranding.agencyName}" als Ersteller anzeigen${agencyBranding.agencyLogo ? `\n- Agentur-Logo einbinden (als Base64 img-Tag): <img src="${agencyBranding.agencyLogo}" alt="${agencyBranding.agencyName}" style="height:40px;" />` : ""}${agencyBranding.agencyWebsite ? `\n- Agentur-Website: ${agencyBranding.agencyWebsite}` : ""}
- Im Footer jeder Seite/Sektion: "Made by ${agencyBranding.agencyName}" anzeigen
- WICHTIG: Schreibe NICHT "Erstellt mit Zovany" — schreibe stattdessen "Erstellt von ${agencyBranding.agencyName}"
` : ""}`;
