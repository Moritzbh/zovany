/**
 * Maps creative format + platform to their native aspect ratio.
 * Used across portal, library, and calendar to render media in its original format.
 */

// Format-specific aspect ratios (CSS aspect-ratio values)
const FORMAT_RATIOS: Record<string, string> = {
  // Portrait / Vertical
  "Reel": "9/16",
  "Story Ad": "9/16",
  "Story": "9/16",

  // Square
  "Single Image Ad": "1/1",
  "Carousel Ad": "1/1",
  "Collection Ad": "1/1",

  // Video — default to 4:5 (Instagram/Facebook standard)
  "Video Ad": "4/5",
};

// Platform-specific overrides for Video Ads
const PLATFORM_VIDEO_RATIOS: Record<string, string> = {
  TikTok: "9/16",
  YouTube: "16/9",
};

/**
 * Extracts the primary platform from a potentially combined platform string.
 * e.g., "Instagram + Facebook" → "Instagram"
 */
function extractPrimaryPlatform(platform: string): string {
  // Handle combined platforms like "Instagram + Facebook"
  const first = platform.split(/\s*[+&,]\s*/)[0].trim();
  return first || platform;
}

/**
 * Returns the CSS aspect-ratio value for a creative based on its format and platform.
 * Examples: "9/16" for Reels, "1/1" for feed posts, "16/9" for YouTube
 */
export function getCreativeAspectRatio(format: string, platform?: string): string {
  // Direct format match
  const ratio = FORMAT_RATIOS[format];

  // For Video Ads, check platform-specific override
  if (format === "Video Ad" && platform) {
    const primary = extractPrimaryPlatform(platform);
    if (PLATFORM_VIDEO_RATIOS[primary]) {
      return PLATFORM_VIDEO_RATIOS[primary];
    }
  }

  return ratio ?? "4/5"; // Default to 4:5 (Instagram feed standard)
}

/**
 * Returns true if the format is portrait/vertical (taller than wide).
 */
export function isPortraitFormat(format: string, platform?: string): boolean {
  const ratio = getCreativeAspectRatio(format, platform);
  return ratio === "9/16";
}

/**
 * Returns a Tailwind-compatible aspect ratio class string.
 * For dynamic use: style={{ aspectRatio: getCreativeAspectRatio(format, platform) }}
 */
export function getAspectRatioStyle(format: string, platform?: string): React.CSSProperties {
  return { aspectRatio: getCreativeAspectRatio(format, platform) };
}
