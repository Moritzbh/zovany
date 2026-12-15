/**
 * VIDEO ANALYSIS SERVICE
 *
 * Uses Gemini Flash 2.0 to analyze video content for ad creatives.
 * Provides brand-fit scoring, hook strength analysis, audience matching,
 * and improvement suggestions.
 */

import { getGeminiClientForAgency, trackedGeminiGenerateJSON } from "@/lib/gemini";
import { prisma } from "@/lib/prisma";

// ── Types ──

export type CampaignType =
  | "retargeting"
  | "prospecting"
  | "traffic"
  | "conversion"
  | "awareness";

export interface SuggestedCampaignType {
  /** Primary recommended campaign type based on video content analysis */
  primary: CampaignType;
  /** Confidence score 0-100 for the classification */
  confidence: number;
  /** Brief reasoning why this campaign type was chosen (German) */
  reasoning: string;
  /** Recommended Meta objective matching the campaign type */
  suggestedObjective: string;
  /** Optional secondary campaign type if the creative could work for multiple */
  secondary?: CampaignType;
}

export interface VideoAnalysisResult {
  brandFitScore: number;
  hookStrength: number;
  contentDescription: string;
  audienceMatch: string;
  suggestedFormats: string[];
  improvements: string[];
  keyMoments: { timestamp: string; description: string }[];
  overallRating: "excellent" | "good" | "average" | "needs_work";
  adCopyRecommendation: string;
  /** AI-classified campaign type recommendation based on video content */
  suggestedCampaignType: SuggestedCampaignType;
}

const VIDEO_ANALYSIS_SYSTEM_PROMPT = `Du bist ein erfahrener Performance-Marketing-Experte und Video-Analyst.
Deine Aufgabe ist es, Werbevideos für Meta Ads (Facebook/Instagram) zu analysieren.

Bewerte anhand: Brand-Fit Score (0-100), Hook-Stärke (0-100), Content-Beschreibung, Zielgruppen-Match, Format-Empfehlungen (Reel Video 9:16 3-90s, Story Video 9:16 1-15s, Feed Video 1:1/4:5 bis 240s, In-Stream Video 16:9 5-15s), Verbesserungsvorschläge, Key Moments, Gesamtbewertung (excellent/good/average/needs_work), Ad Copy Empfehlung.

KAMPAGNEN-TYP KLASSIFIZIERUNG:
Ordne das Video einem primären Kampagnen-Typ zu. Analysiere dafür den Videoinhalt, die Sprache, den CTA-Stil und die Zielgruppenansprache:

- "retargeting": Video richtet sich an Personen, die die Marke/das Produkt BEREITS kennen. Signale: Produktdetails, Preise, Rabattcodes, Testimonials/Reviews, "Du kennst uns bereits"-Sprache, direkte Kaufaufforderung, Warenkorbabbrecher-Ansprache, spezifische Produktfeatures.
- "prospecting": Video richtet sich an NEUE Zielgruppen (Cold Traffic). Signale: Problemdarstellung, emotionaler Hook, Brand-Story, breite Ansprache ohne Produktwissen vorausgesetzt, Awareness-Aufbau, "Kennst du das Problem..."-Muster.
- "traffic": Video will Nutzer auf eine Website/Landingpage leiten. Signale: "Mehr erfahren", "Link in Bio", informativer Content, Blogpost-Charakter, Mehrwert-Content, Educational Content.
- "conversion": Video will eine direkte Handlung auslösen (Kauf, Anmeldung, Download). Signale: Dringlichkeit, zeitlich begrenzte Angebote, Social Proof, starker CTA, Preis-Kommunikation, FOMO-Elemente.
- "awareness": Video will Markenbekanntheit aufbauen. Signale: Storytelling, emotionaler Content, Marken-Werte, kein direkter CTA, Imagefilm-Charakter, Behind-the-Scenes.

Gib für suggestedCampaignType an: primary (Haupttyp), confidence (0-100), reasoning (kurze Begründung auf Deutsch), suggestedObjective (passender Meta-Objective: OUTCOME_AWARENESS, OUTCOME_TRAFFIC, OUTCOME_SALES, OUTCOME_ENGAGEMENT, OUTCOME_LEADS), und optional secondary (Zweittyp, falls das Creative für mehrere Typen geeignet ist).`;

// ── Service Functions ──

export async function analyzeVideo(
  videoUploadId: string,
  clientId: string,
  agencyId: string,
  styleguideContext?: string
): Promise<VideoAnalysisResult> {
  const videoUpload = await prisma.videoUpload.findUniqueOrThrow({
    where: { id: videoUploadId },
  });

  await prisma.videoUpload.update({
    where: { id: videoUploadId },
    data: { analysisStatus: "analyzing" },
  });

  const geminiClient = await getGeminiClientForAgency(agencyId);

  try {
    const brandContext = styleguideContext
      ? `\n\n--- MARKENKONTEXT ---\n${styleguideContext}`
      : "";

    const userPrompt = `Analysiere das folgende Werbevideo für Meta Ads.

Video-Details:
- Dateiname: ${videoUpload.originalName}
- Format: ${videoUpload.mimeType}
- Dateigröße: ${(videoUpload.fileSize / 1024 / 1024).toFixed(1)} MB
${videoUpload.duration ? `- Dauer: ${videoUpload.duration}s` : ""}
${videoUpload.resolution ? `- Auflösung: ${videoUpload.resolution}` : ""}
${brandContext}

Video-URL: ${videoUpload.blobUrl}

Gib die Ergebnisse als JSON zurück mit: brandFitScore, hookStrength, contentDescription, audienceMatch, suggestedFormats, improvements, keyMoments, overallRating, adCopyRecommendation, suggestedCampaignType (mit primary, confidence, reasoning, suggestedObjective, optional secondary).`;

    const analysisResult = await trackedGeminiGenerateJSON<VideoAnalysisResult>(
      geminiClient,
      VIDEO_ANALYSIS_SYSTEM_PROMPT,
      userPrompt,
      {
        clientId,
        agencyId,
        operationType: "video_analysis",
      }
    );

    await prisma.videoUpload.update({
      where: { id: videoUploadId },
      data: {
        analysisResult: JSON.parse(JSON.stringify(analysisResult)),
        analysisStatus: "completed",
      },
    });

    // Propagate campaign type classification to all linked creatives
    if (analysisResult.suggestedCampaignType) {
      const ct = analysisResult.suggestedCampaignType;
      await prisma.generatedCreative.updateMany({
        where: { videoUploadId },
        data: {
          campaignType: ct.primary,
          campaignTypeConfidence: ct.confidence,
          campaignTypeReasoning: ct.reasoning,
        },
      });
    }

    return analysisResult;
  } catch (error) {
    await prisma.videoUpload.update({
      where: { id: videoUploadId },
      data: { analysisStatus: "failed" },
    });
    throw error;
  }
}

export async function getVideoAnalysis(
  videoUploadId: string
): Promise<VideoAnalysisResult | null> {
  const upload = await prisma.videoUpload.findUnique({
    where: { id: videoUploadId },
    select: { analysisResult: true, analysisStatus: true },
  });

  if (!upload || !upload.analysisResult || upload.analysisStatus !== "completed") {
    return null;
  }

  return upload.analysisResult as unknown as VideoAnalysisResult;
}

export async function buildStyleguideContextForVideo(
  clientId: string
): Promise<string | undefined> {
  const styleguide = await prisma.styleguide.findUnique({
    where: { clientId },
  });

  if (!styleguide) return undefined;

  const parts: string[] = [];
  if (styleguide.brandPersonality) parts.push(`Markenpersönlichkeit: ${styleguide.brandPersonality}`);
  if (styleguide.toneOfVoice) parts.push(`Tonalität: ${styleguide.toneOfVoice}`);
  if (styleguide.colors.length > 0) parts.push(`Markenfarben: ${styleguide.colors.join(", ")}`);
  if (styleguide.imageryStyle) parts.push(`Bildsprache: ${styleguide.imageryStyle}`);
  if (styleguide.targetAudience) parts.push(`Zielgruppe: ${styleguide.targetAudience}`);
  if (styleguide.positioning) parts.push(`Positionierung: ${styleguide.positioning}`);

  return parts.length > 0 ? parts.join("\n") : undefined;
}
