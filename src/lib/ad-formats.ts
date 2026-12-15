import { prisma } from "@/lib/prisma";

/**
 * Get all active ad formats from the database.
 */
export async function getAllAdFormats() {
  return prisma.adFormat.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
  });
}

/**
 * Get ad formats filtered by media type.
 */
export async function getAdFormatsByMediaType(mediaType: "image" | "video" | "both") {
  return prisma.adFormat.findMany({
    where: {
      isActive: true,
      mediaType: mediaType === "both" ? undefined : { in: [mediaType, "both"] },
    },
    orderBy: { name: "asc" },
  });
}

/**
 * Get a formatted string of all ad formats for LLM prompts.
 * This is the "knowledge base" that gets injected into creative generation prompts.
 */
export async function getAdFormatsForPrompt(includeVideo = true): Promise<string> {
  const formats = await getAllAdFormats();

  if (formats.length === 0) {
    return "Keine Ad-Formate in der Wissensdatenbank verfügbar.";
  }

  const sections: string[] = [
    "=== META AD-FORMATE WISSENSDATENBANK ===",
    "",
  ];

  for (const format of formats) {
    // Skip video formats if not requested
    if (!includeVideo && format.mediaType === "video") continue;

    const recs = JSON.parse(format.recommendations);
    const aspectRatios = JSON.parse(format.aspectRatios);
    const resolutions = JSON.parse(format.resolutions);
    const placements = JSON.parse(format.placements);

    const mediaLabel = format.mediaType === "video" ? " [VIDEO]"
      : format.mediaType === "both" ? " [BILD+VIDEO]"
      : " [BILD]";

    sections.push(`### ${format.name}${mediaLabel}`);
    sections.push(format.description);
    sections.push(`- Medientyp: ${format.mediaType}`);
    sections.push(`- Seitenverhältnisse: ${aspectRatios.join(", ")}`);
    sections.push(`- Auflösungen: ${resolutions.join(", ")}`);
    sections.push(`- Max Dateigröße: ${format.maxFileSizeMb}MB`);
    sections.push(`- Primary Text: max ${format.primaryTextMaxChars} Zeichen`);
    sections.push(`- Headline: max ${format.headlineMaxChars} Zeichen`);

    if (format.mediaType === "image" || format.mediaType === "both") {
      sections.push(`- Bilder: ${format.minImages}-${format.maxImages}`);
    }

    // Video-specific info
    if ((format.mediaType === "video" || format.mediaType === "both") && format.videoDurationMin != null) {
      sections.push(`- Videolänge: ${format.videoDurationMin}-${format.videoDurationMax}s`);
      if (format.audioRequired) {
        sections.push(`- Audio: Erforderlich`);
      }
      if (format.videoAspectRatios) {
        try {
          const videoRatios = JSON.parse(format.videoAspectRatios);
          sections.push(`- Video-Seitenverhältnisse: ${videoRatios.join(", ")}`);
        } catch { /* ignore */ }
      }
    }

    sections.push(`- Platzierungen: ${placements.join(", ")}`);
    sections.push(`- Empfohlene Branchen: ${recs.industries?.join(", ") || "Alle"}`);
    sections.push(`- Geeignete Ziele: ${recs.goals?.join(", ") || "Alle"}`);
    sections.push(`- Stärken: ${recs.strengths?.join(", ") || "N/A"}`);

    if (format.examples) {
      try {
        const examples = JSON.parse(format.examples);
        if (examples.length > 0) {
          sections.push(`- Beispiele:`);
          for (const ex of examples.slice(0, 2)) {
            sections.push(`    ${ex.industry}: ${ex.example}`);
          }
        }
      } catch { /* ignore */ }
    }

    sections.push("");
  }

  return sections.join("\n");
}

/**
 * Get recommended ad formats based on industry, goal, and historical performance.
 * Returns formats ranked by relevance.
 */
export async function getRecommendedFormats(
  industry: string,
  goal: string,
  performanceData?: { topFormats?: string[] },
  mediaTypeFilter?: "image" | "video" | "all"
): Promise<{ id: string; name: string; score: number; reason: string; mediaType: string }[]> {
  const allFormats = await getAllAdFormats();
  const formats = mediaTypeFilter && mediaTypeFilter !== "all"
    ? allFormats.filter(f => f.mediaType === mediaTypeFilter || f.mediaType === "both")
    : allFormats;
  const industryLower = industry.toLowerCase();
  const goalLower = goal.toLowerCase();

  const scored = formats.map((format) => {
    let score = 0;
    const reasons: string[] = [];
    const recs = JSON.parse(format.recommendations);

    // Industry match
    const matchingIndustry = (recs.industries || []).some(
      (ind: string) => ind.toLowerCase().includes(industryLower) || industryLower.includes(ind.toLowerCase())
    );
    if (matchingIndustry) {
      score += 30;
      reasons.push("Passt zur Branche");
    }

    // Goal match
    const matchingGoal = (recs.goals || []).some(
      (g: string) => g.toLowerCase().includes(goalLower) || goalLower.includes(g.toLowerCase())
    );
    if (matchingGoal) {
      score += 25;
      reasons.push("Passt zum Kampagnenziel");
    }

    // Performance data boost
    if (performanceData?.topFormats?.includes(format.name)) {
      score += 35;
      reasons.push("Hat historisch gut performt");
    }

    // Default baseline for versatile formats
    if (format.name === "Single Image Ad") score += 10;
    if (format.name === "Carousel Ad") score += 5;
    if (format.name === "Reel Video") score += 8; // Reels perform well across industries

    return {
      id: format.id,
      name: format.name,
      score,
      reason: reasons.join(", ") || "Standard-Format",
      mediaType: format.mediaType,
    };
  });

  return scored.sort((a, b) => b.score - a.score);
}
