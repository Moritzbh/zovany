/**
 * Semantic Compression Pipeline
 *
 * Transforms raw extracted text from uploaded documents into structured,
 * performance-relevant data in two Gemini steps:
 *
 * Step 1: STRUCTURE EXTRACTION — Parse raw text into structured JSON
 * Step 2: SEMANTIC COMPRESSION — Reduce to only performance-relevant fields
 *
 * Results are cached on the Client record. Pipeline runs ONCE per onboarding
 * (or when documents change). All future AI calls use compressedData instead
 * of passing raw extracted text — saving tokens and improving output quality.
 */

import { prisma } from "@/lib/prisma";
import { getGeminiClient, getGeminiClientForClient, trackedGeminiGenerateJSON } from "@/lib/gemini";
import { checkBalance, ESTIMATED_COSTS } from "@/lib/balance-guard";

// ── Types ──

export interface StructuredDocumentData {
  core_offer: string;
  products: Array<{
    name: string;
    price: string;
    category: string;
    features: string[];
    benefits: string[];
  }>;
  target_audience: string;
  pain_points: string[];
  desires: string[];
  objections: string[];
  tone_of_voice: string;
  brand_style: string;
  key_messages: string[];
}

export interface CompressedDocumentData {
  core_offer: string;
  top_products: Array<{
    name: string;
    price: string;
    category: string;
    top_benefit: string;
  }>;
  pain_points: string[];
  desires: string[];
  best_hooks: string[];
  tone: string;
  visual_direction: string;
  key_angles: string[];
}

// ── Pipeline ──

/**
 * Run the full 2-step semantic compression pipeline on a client's documents.
 *
 * @param clientId - The client to process
 * @param agencyId - The agency (for billing)
 * @param options.force - Re-run even if already processed
 * @returns The compressed data, or null if no documents with text
 */
export async function runDocumentCompressionPipeline(
  clientId: string,
  agencyId: string,
  options?: { force?: boolean }
): Promise<CompressedDocumentData | null> {
  // Load client with documents
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: {
      id: true,
      name: true,
      industry: true,
      documents: true,
      compressedData: true,
      documentProcessedAt: true,
    },
  });

  if (!client) throw new Error(`Client ${clientId} not found`);

  // Skip if already processed (unless forced)
  if (client.compressedData && client.documentProcessedAt && !options?.force) {
    return JSON.parse(client.compressedData) as CompressedDocumentData;
  }

  // Extract raw text from all documents
  const rawText = extractRawTextFromDocuments(client.documents);
  if (!rawText || rawText.trim().length < 50) {
    // No meaningful text to process
    return null;
  }

  // Pre-check balance for both steps (~2 credits each = 4 total)
  await checkBalance(agencyId, ESTIMATED_COSTS.gemini * 2);

  const gemini = await getGeminiClientForClient(clientId);

  // ── STEP 1: Structure Extraction ──
  const structuredData = await trackedGeminiGenerateJSON<StructuredDocumentData>(
    gemini,
    STRUCTURE_EXTRACTION_SYSTEM,
    buildStructureExtractionPrompt(rawText, client.name, client.industry),
    {
      clientId,
      agencyId,
      operationType: "document_structure_extraction",
    }
  );

  // Save structured data
  await prisma.client.update({
    where: { id: clientId },
    data: { structuredData: JSON.stringify(structuredData) },
  });

  // ── STEP 2: Semantic Compression ──
  const compressedData = await trackedGeminiGenerateJSON<CompressedDocumentData>(
    gemini,
    SEMANTIC_COMPRESSION_SYSTEM,
    buildCompressionPrompt(structuredData),
    {
      clientId,
      agencyId,
      operationType: "document_semantic_compression",
    }
  );

  // Save compressed data + timestamp
  await prisma.client.update({
    where: { id: clientId },
    data: {
      compressedData: JSON.stringify(compressedData),
      documentProcessedAt: new Date(),
    },
  });

  return compressedData;
}

// ── Helpers ──

/**
 * Extract all raw text from the client's documents JSON field.
 */
function extractRawTextFromDocuments(documentsJson: string | null): string {
  if (!documentsJson) return "";
  try {
    const docs = JSON.parse(documentsJson) as Array<{
      name: string;
      extractedText?: string;
    }>;
    return docs
      .filter((d) => d.extractedText && d.extractedText.trim().length > 0)
      .map((d) => `[${d.name}]\n${d.extractedText!.trim()}`)
      .join("\n\n---\n\n");
  } catch {
    return "";
  }
}

/**
 * Get compressed document data for a client (from cache).
 * Returns null if not yet processed.
 */
export async function getCompressedDocumentData(
  clientId: string
): Promise<CompressedDocumentData | null> {
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: { compressedData: true },
  });
  if (!client?.compressedData) return null;
  try {
    return JSON.parse(client.compressedData) as CompressedDocumentData;
  } catch {
    return null;
  }
}

/**
 * Build a concise context string from compressed data for injection into AI prompts.
 * This replaces the old "raw document dump" approach.
 */
export function buildCompressedContext(data: CompressedDocumentData): string {
  const lines: string[] = [];
  lines.push(`--- KUNDENDOKUMENTE (komprimiert) ---`);
  lines.push(`Kernangebot: ${data.core_offer}`);
  lines.push(`Tonalitaet: ${data.tone}`);
  lines.push(`Visuelle Richtung: ${data.visual_direction}`);

  if (data.top_products.length > 0) {
    lines.push(`\nTop-Produkte:`);
    for (const p of data.top_products) {
      lines.push(`  - ${p.name} (${p.price}, ${p.category}): ${p.top_benefit}`);
    }
  }

  if (data.pain_points.length > 0) {
    lines.push(`\nSchmerzpunkte der Zielgruppe: ${data.pain_points.join(", ")}`);
  }
  if (data.desires.length > 0) {
    lines.push(`Wuensche der Zielgruppe: ${data.desires.join(", ")}`);
  }
  if (data.best_hooks.length > 0) {
    lines.push(`Beste Hooks: ${data.best_hooks.join(", ")}`);
  }
  if (data.key_angles.length > 0) {
    lines.push(`Kreativ-Winkel: ${data.key_angles.join(", ")}`);
  }

  return lines.join("\n");
}

// ── Prompts ──

const STRUCTURE_EXTRACTION_SYSTEM = `Du bist ein Senior Marketing Analyst. Deine Aufgabe: Extrahiere aus Kundendokumenten (Brandbooks, PDFs, Briefings) alle strukturierten Marketing-relevanten Informationen. Sei praezise und vollstaendig. Antworte ausschliesslich in validem JSON.`;

function buildStructureExtractionPrompt(
  rawText: string,
  clientName: string,
  industry: string | null
): string {
  return `Analysiere die folgenden Dokumente von "${clientName}" (Branche: ${industry || "Nicht angegeben"}).

Extrahiere ALLE marketing-relevanten Informationen in folgendes JSON-Format:
{
  "core_offer": "Was ist das Hauptangebot/USP des Kunden? (1-2 Saetze)",
  "products": [
    {
      "name": "Produktname",
      "price": "Preis oder Preisrange",
      "category": "Produktkategorie",
      "features": ["Feature 1", "Feature 2"],
      "benefits": ["Nutzen 1", "Nutzen 2"]
    }
  ],
  "target_audience": "Detaillierte Zielgruppenbeschreibung",
  "pain_points": ["Schmerzpunkt 1", "Schmerzpunkt 2"],
  "desires": ["Wunsch 1", "Wunsch 2"],
  "objections": ["Einwand 1", "Einwand 2"],
  "tone_of_voice": "Beschreibung der Markentonalitaet",
  "brand_style": "Beschreibung des visuellen Markenstils",
  "key_messages": ["Kernbotschaft 1", "Kernbotschaft 2"]
}

Regeln:
- Wenn eine Information nicht vorhanden ist, setze einen leeren String oder leeres Array.
- Extrahiere maximal 10 Produkte (die wichtigsten).
- Fasse Informationen zusammen, kopiere nicht woertlich.

DOKUMENTE:
${rawText.substring(0, 12000)}`;
}

const SEMANTIC_COMPRESSION_SYSTEM = `Du bist ein Performance-Marketing-Experte. Deine Aufgabe: Komprimiere strukturierte Kundendaten auf das Minimum, das fuer hochperformante Ad-Creatives benoetigt wird. Entferne alles Redundante. Behalte NUR was fuer Hooks, Angles und Conversions relevant ist. Antworte ausschliesslich in validem JSON.`;

function buildCompressionPrompt(structured: StructuredDocumentData): string {
  return `Komprimiere die folgenden strukturierten Kundendaten fuer Performance-Marketing.

ZIEL: Minimale Token-Anzahl bei maximaler Relevanz fuer Ad-Creatives.

INPUT:
${JSON.stringify(structured, null, 2)}

Erstelle folgendes komprimiertes JSON:
{
  "core_offer": "USP in einem Satz",
  "top_products": [
    {
      "name": "...",
      "price": "...",
      "category": "...",
      "top_benefit": "Wichtigster Nutzen in einem Satz"
    }
  ],
  "pain_points": ["Max 5 wichtigste Schmerzpunkte — kurz und knackig"],
  "desires": ["Max 5 wichtigste Wuensche — kurz und knackig"],
  "best_hooks": ["5-7 Ad-Hooks die sofort Aufmerksamkeit erzeugen"],
  "tone": "Tonalitaet in 2-3 Worten (z.B. 'Professionell, warm, direkt')",
  "visual_direction": "Visuelle Richtung in 1 Satz",
  "key_angles": ["3-5 kreative Winkel/Angles fuer Ads"]
}

Regeln:
- Maximal 5 top_products
- Jeder Eintrag so kurz wie moeglich
- best_hooks muessen als Ad-Headlines funktionieren
- key_angles sind kreative Perspektiven fuer verschiedene Ads`;
}
