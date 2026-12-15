/**
 * Expert prompt for Brand Style Guide generation via Manus AI.
 * Manus creates the full visual output — we don't ask for JSON.
 * Based on "Der perfekte Brand Style Guide: Aufbau, Inhalte und Best Practices fuer den DACH-Raum"
 */

export interface AgencyBranding {
  agencyName: string;
  agencyLogo?: string | null; // Base64 encoded image
  agencyWebsite?: string | null;
  primaryColor?: string | null;
  secondaryColor?: string | null;
  accentColor?: string | null;
  brandFont?: string | null;
}

function buildAgencyBrandingBlock(agency?: AgencyBranding | null): string {
  if (!agency) return "";
  return `

AGENTUR-BRANDING (White-Label):
Das Dokument wird im Auftrag der Agentur "${agency.agencyName}" erstellt.
- Im Header/Deckblatt: Agentur-Name "${agency.agencyName}" als Ersteller anzeigen${agency.agencyLogo ? `\n- Agentur-Logo einbinden (als Base64 img-Tag): <img src="${agency.agencyLogo}" alt="${agency.agencyName}" style="height:40px;" />` : ""}${agency.agencyWebsite ? `\n- Agentur-Website: ${agency.agencyWebsite}` : ""}
- Im Footer jeder Seite/Sektion: "Made by ${agency.agencyName}" anzeigen
- WICHTIG: Schreibe NICHT "Erstellt mit Zovany" — schreibe stattdessen "Erstellt von ${agency.agencyName}"
`;
}

export const BRAND_STYLEGUIDE_PROMPT = (
  clientName: string,
  website: string,
  industry: string,
  crawledData: string,
  agencyBranding?: AgencyBranding | null,
  instagramUrl?: string | null,
  tiktokUrl?: string | null,
  clientLogoUrl?: string | null
) => `Du bist ein weltweit fuehrender Brand-Stratege und Corporate-Design-Experte. Erstelle einen VOLLSTAENDIGEN, professionellen Brand Style Guide fuer "${clientName}".

VORGEHEN — DREISTUFIGER PROZESS:

1. WEBSITE-ANALYSE: Analysiere die gecrawlten Website-Daten und extrahiere ALLE visuellen Elemente:
   - Exakte Farben (HEX-Werte) die auf der Website verwendet werden
   - Schriftarten und Typografie der Website
   - Bildstil und visuelle Sprache
   - Kommunikationsstil und Markenbotschaft
   - Logo-Beschreibung
   - Zielgruppe

2. SOCIAL-MEDIA-ANALYSE: Wenn Instagram- oder TikTok-Profile angegeben sind, besuche und analysiere diese Profile:
   - Content-Stil und visuelle Tonalitaet (Farben, Filter, Bildstil)
   - Posting-Frequenz und Content-Formate (Reels, Stories, Karussells, Bilder)
   - Engagement-Muster und Community-Interaktion
   - Top-performende Inhalte und wiederkehrende Themen
   - Tonalitaet in Captions und Kommentaren
   - Hashtag-Strategie
   Integriere diese Erkenntnisse in den gesamten Style Guide — insbesondere in Tone of Voice, Bildsprache und Social Media Guidelines.

3. BRANCHENKONTEXT: Recherchiere die Branche "${industry || "nicht angegeben"}" online. Ordne die Marke ein, identifiziere Branchenstandards und Differenzierungspotenziale.

4. STRATEGISCHE ENTSCHEIDUNGEN: Definiere Marken-Archetyp, Brand Story, Mission, Vision, USP und die komplette visuelle/sprachliche Identitaet.

WEBSITE: ${website || "Keine URL"}
INSTAGRAM: ${instagramUrl || "Nicht angegeben"}
TIKTOK: ${tiktokUrl || "Nicht angegeben"}
BRANCHE: ${industry || "Nicht angegeben"}${clientLogoUrl ? (clientLogoUrl.startsWith("data:") ? `\nKUNDENLOGO (BASE64): Das Kundenlogo ist als Base64 Data URI verfuegbar. Binde es im Deckblatt und ueberall dort im Style Guide ein, wo das Logo referenziert oder gezeigt werden soll. Verwende exakt diesen Wert als src-Attribut im <img>-Tag:\n<img src="${clientLogoUrl}" alt="${clientName} Logo" style="max-height:80px;" />\nWICHTIG: Kopiere die GESAMTE data:image/...-URL (inklusive base64-Daten) als src. Kuerze oder veraendere den Wert NICHT.` : `\nKUNDENLOGO-URL: ${clientLogoUrl}\nWICHTIG: Das Kundenlogo ist unter der obigen URL verfuegbar. Binde es im Deckblatt als <img>-Tag ein und verwende es ueberall dort im Style Guide, wo das Logo referenziert oder gezeigt werden soll. Nutze die URL direkt als src-Attribut.`) : ""}

GECRAWLTE WEBSITE-DATEN:
${crawledData || "Keine Daten — leite alles aus Firmenname und Branche ab."}

ERSTELLE EINE PROFESSIONELLE, VISUELL ANSPRECHENDE WEBSEITE (HTML/CSS) als Brand Style Guide mit folgenden Kapiteln:

1. DECKBLATT — Markenname gross, "Brand Style Guide", Datum, Agentur-Branding (siehe unten)

2. STRATEGISCHES FUNDAMENT
   - Brand Story (Warum existiert die Marke?)
   - Mission & Vision
   - Markenpersoenlichkeit & Archetyp
   - Markenwerte (4-6 Werte mit Erklaerung)
   - Positionierung & USP
   - Zielgruppen (primaer & sekundaer)

3. FARBWELT
   - WICHTIG: Verwende ausschliesslich die Farben die du von der Website und dem Branding des Kunden extrahiert hast! Erfinde KEINE eigenen Farben. Leite Primaer-, Sekundaer- und Akzentfarben direkt aus den Website-Farben ab.
   - Primaerfarben mit grossen Farbfeldern, HEX, RGB Werten
   - Sekundaer- und Akzentfarben (abgeleitet vom bestehenden Farbschema)
   - Neutrale Farben
   - Farbverhaeltnis (60-30-10 Regel)
   - Erlaubte und verbotene Farbkombinationen
   - Barrierefreiheits-Hinweise (WCAG AA)

4. TYPOGRAFIE
   - Verwende die Schriftarten die auf der Website des Kunden eingesetzt werden
   - Hausschrift (Headlines) — gross dargestellt mit Beispieltext
   - Textschrift (Body) — gross dargestellt
   - Typografische Hierarchie: H1-H6, Body, Small, Caption mit Groessen und Gewichten
   - Zeilenabstaende und Buchstabenabstand

5. LOGO & VISUELLE MARKE
   - Logo-Beschreibung und Markenzeichen-Typ
   - Schutzraum, Mindestgroessen (Print & Digital)
   - Farbvarianten
   - Verbotene Anwendungen (5-8 Don'ts)

6. BILDSPRACHE & FOTOGRAFIE
   - Fotostil, Motivwelt, Licht & Stimmung (basierend auf Website-Analyse)
   - Bildstil Do's und Don'ts
   - Grafische Elemente, Icon-Stil

7. TONE OF VOICE & CORPORATE LANGUAGE
   - Kommunikationsstil (4 Dimensionen: Charakter, Ton, Sprache, Zweck)
   - Ansprache (Du vs. Sie) — basierend auf dem was die Website aktuell nutzt
   - Gendergerechte Sprache
   - Corporate Wording (bevorzugte/vermiedene Begriffe)
   - 4-6 konkrete Tone-Beispiele (Richtig vs. Falsch)

8. SOCIAL MEDIA GUIDELINES
   - Instagram, Facebook, LinkedIn, TikTok
   - Plattform-spezifischer Stil, Formate, Ton, Hashtag-Strategie, Posting-Frequenz

9. ANWENDUNGSBEISPIELE
   - Digital, Print, Werbung

DESIGN-ANFORDERUNGEN:
- ALLE FARBEN IM STYLE GUIDE MUESSEN VON DER WEBSITE DES KUNDEN STAMMEN — verwende deren exaktes Farbschema als Basis fuer das gesamte Design des Style Guides
- Das Deckblatt soll die Hauptfarbe der Marke als Hintergrund nutzen
- Modernes, minimalistisches Design mit viel Weissraum
- Grosse, uebersichtliche Kapitel-Trennseiten mit Nummer und Titel
- Farbfelder als grosse, visuell ansprechende Bloecke (nicht kleine Kreise)
- Typografie-Showcase: Schriftarten gross und prominent darstellen
- Do/Don't Bereiche in Gruen/Rot Karten
- Professionelle Tabellen fuer die Hierarchie
- Responsive Layout, druckbar als PDF
- Schreibe alle Texte auf Deutsch
- KEINE generischen Phrasen — alles spezifisch fuer "${clientName}"
- Qualitaet wie ein 5.000 EUR Agentur-Deliverable

WICHTIG: Erstelle das komplette Dokument als einzelne, zusammenhaengende HTML-Seite mit eingebettetem CSS. Das Ergebnis soll sofort als professioneller Brand Style Guide nutzbar sein.
${buildAgencyBrandingBlock(agencyBranding)}`;
