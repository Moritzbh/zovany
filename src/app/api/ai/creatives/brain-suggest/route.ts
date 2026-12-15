import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getGeminiClientForAgency, trackedGeminiGenerateJSONMultimodal, buildClientContext } from "@/lib/gemini";
import { checkBalance, ESTIMATED_COSTS } from "@/lib/balance-guard";

interface DetectedProduct {
  productId: string;
  productTitle: string;
  productUrl: string;
  confidence: number;
}

interface BrainSuggestion {
  headline: string;
  primaryText: string;
  description: string;
  callToAction: string;
  funnelStage: string;
  funnelReason: string;
  websiteUrl: string;
  urlMatchedFromStage: string;
  funnelMismatchWarning: string | null;
  campaignType: string;
  campaignTypeConfidence: number;
  campaignTypeReasoning: string;
  detectedProducts: DetectedProduct[];
  productUrlSource: "single_product" | "collection" | "funnel" | "manual" | null;
  creativeIntent: "PRODUCT" | "SERVICE" | "PORTFOLIO" | "PRICING" | "CONTACT" | "BRAND" | "LEAD_MAGNET" | "OTHER";
  matchedPageType: string | null;
}

// Max 20 MB for inline base64 (Gemini supports up to ~20 MB inline)
const MAX_FILE_SIZE = 20 * 1024 * 1024;

/**
 * POST /api/ai/creatives/brain-suggest
 *
 * Uses the Client Brain + multimodal analysis to generate ad copy suggestions.
 * Analyzes the actual creative (image/video) to determine funnel stage and matching URL.
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const { clientId, platform, format, websiteUrl, fileBase64, fileMimeType } = await req.json();
  if (!clientId) {
    return NextResponse.json({ error: "clientId ist erforderlich" }, { status: 400 });
  }

  // Validate file size if provided (base64 is ~33% larger than raw)
  if (fileBase64 && fileBase64.length > MAX_FILE_SIZE * 1.37) {
    return NextResponse.json({ error: "Datei zu groß (max. 20 MB)" }, { status: 400 });
  }

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

  try {
    await checkBalance(agencyId, ESTIMATED_COSTS.gemini);

    const clientContext = await buildClientContext(clientId);
    const gemini = await getGeminiClientForAgency(agencyId);

    const hasMedia = fileBase64 && fileMimeType;

    const systemPrompt = `Du bist ein erfahrener Meta Ads Copywriter und Performance-Marketing-Experte.
Du hast Zugriff auf das vollständige Client Brain — alle Daten, Analysen, Strategien und Performance-Daten des Kunden.

${hasMedia ? `WICHTIG: Dir wird das tatsächliche Creative (Bild oder Video) mitgesendet. Du MUSST den Inhalt des Creatives analysieren:
- Was wird gezeigt? Was ist die Botschaft?
- Welcher Call-to-Action wird im Creative kommuniziert? (z.B. "Schreib uns bei WhatsApp", "Jetzt Termin buchen", "Mehr erfahren", "Quiz starten" etc.)
- Auf welcher Awareness-Stufe befindet sich das Creative basierend auf dem INHALT?` : ""}

Deine Aufgabe: Generiere optimale Ad-Copy-Vorschläge basierend auf dem Client Brain${hasMedia ? " und der Analyse des Creatives" : ""}.

Regeln:
- Headline: Max 40 Zeichen, knackig, aufmerksamkeitsstark
- Primary Text: Max 125 Zeichen empfohlen (wird über dem Bild angezeigt), emotional und handlungsorientiert
- Description: Max 30 Zeichen, kurz und prägnant (wird unter der Headline angezeigt)
- Call-to-Action: Wähle den passendsten aus: SHOP_NOW, LEARN_MORE, SIGN_UP, BOOK_NOW, CONTACT_US, DOWNLOAD, GET_OFFER, GET_QUOTE, SUBSCRIBE, WATCH_MORE, APPLY_NOW, ORDER_NOW, SEND_MESSAGE

AWARENESS-STUFE (funnelStage) — bestimme anhand des gesamten Creative-Inhalts:
${hasMedia ? "→ Analysiere den INHALT: Welches Problem wird angesprochen? Wie bewusst ist die Zielgruppe? Wie direkt ist die Ansprache?" : "→ Basierend auf dem aktuellen Creative-Mix und der Strategie"}
→ TOFU: Erstkontakt, Problem bewusst machen, Aufmerksamkeit erzeugen, breite Ansprache, kalte Zielgruppe
→ MOFU: Lösung vorstellen, Vertrauen aufbauen, Interesse vertiefen, warme Zielgruppe
→ BOFU: Direkte Handlungsaufforderung, konkretes Angebot, kaufbereite Zielgruppe

═══════════════════════════════════════════════════════════
URL-ZUORDNUNG (websiteUrl) — INTENT-BASIERTE ZUORDNUNG
═══════════════════════════════════════════════════════════

${hasMedia ? `SCHRITT 1 — CREATIVE-INTENT ERKENNEN (creativeIntent):
Analysiere das Creative (Bild/Video + Text-Overlays + CTA) und bestimme die HAUPTABSICHT:

• PRODUCT    — Ein konkretes Produkt wird gezeigt/beworben (E-Commerce-Artikel, Ware)
• SERVICE    — Eine konkrete Dienstleistung/Leistung wird beworben (Beratung, Coaching, Agentur-Service)
• PORTFOLIO  — Referenz/Case Study/Projekt/Showreel wird gezeigt ("Das haben wir gemacht")
• PRICING    — Preise/Pakete/Tarife stehen im Fokus
• CONTACT    — Kontaktaufnahme ist das Ziel (Termin, Anruf, WhatsApp, Demo, Beratungsgespräch)
• LEAD_MAGNET — Quiz, Checkliste, Whitepaper, Webinar-Anmeldung, Freebie
• BRAND      — Markenaufbau, Story, Werte, kein konkretes Angebot
• OTHER      — Keine der Kategorien passt klar

→ Setze "creativeIntent" auf den erkannten Wert.

SCHRITT 2 — URL-MATCHING (smart, nicht stur hierarchisch):

Prüfe für die erkannte creativeIntent, welche URL-Quelle am besten passt:

╔════════════════════════════════════════════════════════╗
║ INTENT → BEVORZUGTE URL-QUELLE                         ║
╠════════════════════════════════════════════════════════╣
║ PRODUCT     → 1. Katalog (pageType=PRODUCT) 2. Funnel  ║
║ SERVICE     → 1. Katalog (pageType=SERVICE) 2. Funnel  ║
║ PORTFOLIO   → Katalog (pageType=PORTFOLIO)             ║
║ PRICING     → Katalog (pageType=PRICING)               ║
║ CONTACT     → 1. Funnel (passender Kanal) 2. CONTACT   ║
║ LEAD_MAGNET → Funnel-URL (höchste Priorität!)          ║
║ BRAND       → Funnel (TOFU) oder Haupt-Website         ║
║ OTHER       → Haupt-Website                            ║
╚════════════════════════════════════════════════════════╝

SMART-PRIORITÄT (wichtig!):
• Wenn ein KONKRETES Produkt/Service im Creative gezeigt wird UND im Katalog eindeutig findbar ist
  → Katalog-URL gewinnt IMMER gegen allgemeine Funnel-URL (spezifisch > generisch).
• Wenn das Creative einen Kanal/Aktion nennt ("WhatsApp", "Quiz", "Termin buchen", "Jetzt Angebot")
  → Funnel-URL gewinnt (passender Conversion-Pfad).
• LEAD_MAGNET-Creatives → immer Funnel-URL (Opt-in-Seite), niemals Produktseite.

SCHRITT 3 — KATALOG DURCHSUCHEN:
Falls Katalog-URL gewählt wird, durchsuche den Landing-Page-Katalog nach passenden Einträgen
(Titel, Kategorie, Beschreibung, visuelle Merkmale) und fülle "detectedProducts" aus.

SCHRITT 4 — websiteUrl & Felder setzen:
• GENAU 1 Katalog-Eintrag passt    → websiteUrl = dessen URL, productUrlSource = "single_product",
                                       matchedPageType = pageType des Eintrags (z.B. "PRODUCT", "SERVICE")
• 2+ passen                         → websiteUrl = gemeinsame Übersichts-URL (abgeleitet aus Katalog,
                                       z.B. /products, /leistungen, /portfolio — NICHT Homepage!),
                                       productUrlSource = "collection", matchedPageType = der pageType
• Funnel-URL gewinnt                → websiteUrl = Funnel-URL, productUrlSource = "funnel",
                                       matchedPageType = null, detectedProducts = []
• Keine passende Quelle             → websiteUrl = Haupt-Website, productUrlSource = "manual",
                                       matchedPageType = null, detectedProducts = []` : `Ohne Media-Analyse:
• creativeIntent = "OTHER"
• Wenn Funnel-URLs hinterlegt: Funnel-URL zur empfohlenen Stage wählen, productUrlSource = "funnel"
• Sonst: Haupt-Website, productUrlSource = "manual"
• matchedPageType = null, detectedProducts = []`}

═══════════════════════════════════════════════════════════

WICHTIG:
- "detectedProducts" MUSS IMMER im JSON enthalten sein (Array, leer [] wenn nichts).
- "productUrlSource" MUSS IMMER gesetzt sein: "funnel" | "single_product" | "collection" | "manual".
- Verwende NUR URLs die EXAKT im Client Brain stehen. Erfinde KEINE URLs.

- urlMatchedFromStage: Die Funnel-Stufe (TOFU/MOFU/BOFU) unter der die gewählte URL beim Kunden hinterlegt ist. Nur relevant wenn productUrlSource = "funnel". Sonst null oder leer.
- funnelMismatchWarning: ${hasMedia ? `NUR wenn productUrlSource = "funnel" UND die erkannte Awareness-Stufe (funnelStage) NICHT zur Stufe der gewählten URL (urlMatchedFromStage) passt: kurze Warnung. Sonst: null.` : "null"}

KAMPAGNEN-TYP (campaignType) — Ordne dem Creative den passenden Meta-Kampagnen-Typ zu:
- "retargeting": Produktdetails, Preise, Rabattcodes, Testimonials, direkte Kaufaufforderung, "Du kennst uns"-Sprache.
- "prospecting": Problemdarstellung, emotionaler Hook, Brand-Story, breite Ansprache.
- "traffic": "Mehr erfahren", informativer Content, Educational Content.
- "conversion": Dringlichkeit, zeitlich begrenzte Angebote, Social Proof, starker CTA, FOMO.
- "awareness": Storytelling, emotionaler Content, Marken-Werte, kein direkter CTA.
- campaignTypeConfidence: 0-100, wie sicher bist du bei der Einordnung
- campaignTypeReasoning: Kurze Begründung auf Deutsch

Schreibe auf Deutsch. Beachte den Ton, die Markenwerte und die Zielgruppe aus dem Styleguide.`;

    const userPrompt = `${clientContext}

---

Der Nutzer lädt ein manuelles Creative hoch mit diesen Parametern:
- Plattform: ${platform || "Instagram + Facebook"}
- Format: ${format || "Single Image Ad"}
${websiteUrl ? `- Landing Page: ${websiteUrl}` : ""}
${hasMedia ? `- Creative-Datei: Wurde als ${fileMimeType?.startsWith("video/") ? "Video" : "Bild"} mitgesendet. Analysiere den Inhalt sorgfältig.` : ""}

Generiere 1 optimalen Vorschlag. ALLE Felder sind Pflicht. Antworte als JSON:
{
  "headline": "...",
  "primaryText": "...",
  "description": "...",
  "callToAction": "SHOP_NOW|LEARN_MORE|...",
  "funnelStage": "TOFU|MOFU|BOFU",
  "funnelReason": "Begründung...",
  "creativeIntent": "PRODUCT|SERVICE|PORTFOLIO|PRICING|CONTACT|BRAND|LEAD_MAGNET|OTHER",
  "matchedPageType": "PRODUCT|SERVICE|PORTFOLIO|PRICING|CONTACT|ABOUT|FEATURE|LANDING|OTHER|null",
  "detectedProducts": [{"productId": "clu...", "productTitle": "Eintrag aus Katalog", "productUrl": "https://shop.de/eintrag", "confidence": 85}],
  "productUrlSource": "single_product|collection|funnel|manual",
  "websiteUrl": "https://...",
  "urlMatchedFromStage": "BOFU|null",
  "funnelMismatchWarning": null,
  "campaignType": "conversion",
  "campaignTypeConfidence": 85,
  "campaignTypeReasoning": "Kurze Begründung..."
}

WICHTIG zu detectedProducts:
- MUSS ein Array sein, auch wenn leer: []
- Wenn Landing-Page-Katalog vorhanden: passende Einträge hier eintragen (Produkte, Services, Portfolio-Cases etc.)
- productId und productUrl MÜSSEN exakt aus dem Katalog im Client Brain stammen
- Bei erkanntem Eintrag: websiteUrl = productUrl des Eintrags, matchedPageType = pageType des Eintrags`;

    const media = hasMedia ? { base64: fileBase64, mimeType: fileMimeType } : null;

    const suggestion = await trackedGeminiGenerateJSONMultimodal<BrainSuggestion>(
      gemini,
      systemPrompt,
      userPrompt,
      media,
      { clientId, agencyId, operationType: "creative_suggest" as const }
    );

    return NextResponse.json({ suggestion });
  } catch (error) {
    console.error("[Brain Suggest] Error:", error);
    return NextResponse.json(
      { error: "KI-Vorschlag fehlgeschlagen" },
      { status: 500 }
    );
  }
}
