/**
 * META CONTENT SCANNER — Pre-deploy compliance check for ad creatives
 *
 * Uses Gemini to scan creative text against Meta Advertising Policies.
 * Catches policy violations before upload to prevent ad rejections.
 */

import { getGeminiClientForAgency } from "@/lib/gemini";
import { MissingCredentialError } from "@/lib/ai-credentials";

export interface ComplianceResult {
  compliant: boolean;
  issues: ComplianceIssue[];
  severity: "PASS" | "WARNING" | "BLOCK";
  summary: string;
}

interface ComplianceIssue {
  category: string;
  description: string;
  severity: "WARNING" | "BLOCK";
  suggestion: string;
}

const META_POLICY_SYSTEM_PROMPT = `Du bist ein Meta Advertising Policy Compliance-Experte.
Analysiere den folgenden Ad-Text auf Verstöße gegen Meta's Werberichtlinien.

Prüfe auf folgende Kategorien:

1. **Irreführende Claims** (BLOCK):
   - Unrealistische Versprechungen ("Garantiert 10x Umsatz")
   - Falsche Dringlichkeit ("Nur noch heute!")
   - Gefälschte Testimonials oder Ergebnisse

2. **Verbotene Inhalte** (BLOCK):
   - Diskriminierende Inhalte
   - Tabak, Drogen, Waffen
   - Adult Content / Nacktheit
   - Multilevel Marketing Schemata

3. **Persönliche Attribute** (BLOCK):
   - Direkte Ansprache persönlicher Eigenschaften ("Du bist übergewichtig")
   - Gesundheitliche Behauptungen ohne Grundlage
   - Finanzielle Situation implizieren ("Schulden?")

4. **Before/After Claims** (WARNING):
   - Vorher/Nachher Vergleiche (bei Gesundheit/Beauty)
   - Übertriebene Transformationsversprechen

5. **Übermäßiger Text** (WARNING):
   - Text der >20% des Bildes einnimmt (im Prompt beschrieben)
   - ALL CAPS in Headlines

6. **Clickbait** (WARNING):
   - Sensationelle Überschriften
   - Irreführende CTAs
   - Engagement Bait ("Teile wenn du zustimmst")

Antworte im JSON-Format:
{
  "compliant": boolean,
  "issues": [
    {
      "category": "string",
      "description": "string",
      "severity": "WARNING" | "BLOCK",
      "suggestion": "string"
    }
  ],
  "summary": "string (1-2 Sätze)"
}

Wenn keine Verstöße gefunden werden, setze compliant=true und issues=[].`;

/**
 * Scan creative text for Meta Advertising Policy compliance.
 */
export async function scanCreativeForCompliance(
  creative: {
    headline: string;
    primaryText: string;
    callToAction: string;
    imagePrompt?: string;
  },
  agencyId: string,
): Promise<ComplianceResult> {
  try {
    const client = await getGeminiClientForAgency(agencyId);

    const prompt = `Prüfe diesen Ad-Text auf Meta Policy Compliance:

**Headline:** ${creative.headline}
**Primary Text:** ${creative.primaryText}
**Call to Action:** ${creative.callToAction}
${creative.imagePrompt ? `**Bild-Beschreibung:** ${creative.imagePrompt}` : ""}`;

    const response = await client.ai.models.generateContent({
      model: "gemini-2.5-flash-lite",
      config: {
        systemInstruction: META_POLICY_SYSTEM_PROMPT,
        responseMimeType: "application/json",
        temperature: 0.1, // Low temperature for consistent compliance checks
      },
      contents: prompt,
    });

    const responseText = response.text || "";
    const parsed = JSON.parse(responseText);

    // Determine overall severity
    const hasBlock = parsed.issues?.some(
      (i: ComplianceIssue) => i.severity === "BLOCK"
    );
    const hasWarning = parsed.issues?.some(
      (i: ComplianceIssue) => i.severity === "WARNING"
    );

    return {
      compliant: parsed.compliant ?? true,
      issues: parsed.issues || [],
      severity: hasBlock ? "BLOCK" : hasWarning ? "WARNING" : "PASS",
      summary: parsed.summary || "Keine Verstöße gefunden.",
    };
  } catch (error) {
    // BYOK plans without a Gemini key (DEMO without setup) — distinguish
    // from a real scanner failure so the UI message matches the cause.
    if (error instanceof MissingCredentialError) {
      return {
        compliant: true,
        issues: [
          {
            category: "SCANNER_SKIPPED",
            description: "Compliance-Check übersprungen — kein Gemini-Schlüssel hinterlegt",
            severity: "WARNING",
            suggestion: "Eigene Texte sorgfältig auf Meta-Richtlinien prüfen oder Gemini-Key in Settings → API-Keys eintragen.",
          },
        ],
        severity: "WARNING",
        summary: "Compliance-Check übersprungen — bitte manuell prüfen.",
      };
    }
    console.error("Content Scanner Fehler:", error);
    // On scanner failure, allow with warning rather than blocking
    return {
      compliant: true,
      issues: [
        {
          category: "SCANNER_ERROR",
          description: "Compliance-Check konnte nicht durchgeführt werden",
          severity: "WARNING",
          suggestion: "Manuell prüfen vor dem Deployment",
        },
      ],
      severity: "WARNING",
      summary: "Automatischer Check fehlgeschlagen — manuelle Prüfung empfohlen.",
    };
  }
}

/**
 * Batch scan multiple creatives for compliance.
 * Returns results keyed by creative ID.
 */
export async function scanCreativeBatch(
  creatives: Array<{
    id: string;
    headline: string;
    primaryText: string;
    callToAction: string;
    imagePrompt?: string;
  }>,
  agencyId: string,
): Promise<Map<string, ComplianceResult>> {
  const results = new Map<string, ComplianceResult>();

  // Process in parallel (max 5 concurrent)
  const batchSize = 5;
  for (let i = 0; i < creatives.length; i += batchSize) {
    const batch = creatives.slice(i, i + batchSize);
    const batchResults = await Promise.all(
      batch.map(async (creative) => {
        const result = await scanCreativeForCompliance(creative, agencyId);
        return { id: creative.id, result };
      })
    );

    for (const { id, result } of batchResults) {
      results.set(id, result);
    }
  }

  return results;
}
