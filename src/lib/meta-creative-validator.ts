/**
 * META CREATIVE VALIDATOR — Pre-upload validation for Meta ad creatives
 *
 * Validates text limits, image dimensions, aspect ratios, and file sizes
 * against the AdFormat knowledge base before uploading to Meta.
 * Prevents Meta rejections by catching issues early.
 */

interface AdFormatSpec {
  primaryTextMaxChars: number;
  headlineMaxChars: number;
  aspectRatios: string; // JSON: ["1:1", "4:5"]
  resolutions: string;  // JSON: ["1080x1080", "1080x1350"]
  maxFileSizeMb: number;
  fileTypes: string;    // JSON: ["JPG", "PNG"]
}

interface TextValidationResult {
  valid: boolean;
  issues: string[];
  fixes: {
    headline?: string;
    primaryText?: string;
  };
}

interface ImageValidationResult {
  valid: boolean;
  issues: string[];
  width: number;
  height: number;
  aspectRatio: string;
  fileSizeMb: number;
  needsResize: boolean;
  suggestedResolution?: { width: number; height: number };
}

export interface CreativeValidationResult {
  valid: boolean;
  textValidation: TextValidationResult;
  imageValidation: ImageValidationResult | null;
  allIssues: string[];
}

/**
 * Validate creative text against ad format limits.
 * Auto-truncates text that exceeds limits and returns fixed versions.
 */
export function validateCreativeText(
  headline: string,
  primaryText: string,
  adFormat: AdFormatSpec
): TextValidationResult {
  const issues: string[] = [];
  const fixes: { headline?: string; primaryText?: string } = {};

  // Headline validation
  if (headline.length > adFormat.headlineMaxChars) {
    issues.push(
      `Headline zu lang: ${headline.length}/${adFormat.headlineMaxChars} Zeichen`
    );
    // Truncate at word boundary
    fixes.headline = truncateAtWord(headline, adFormat.headlineMaxChars);
  }

  // Primary text validation
  if (primaryText.length > adFormat.primaryTextMaxChars) {
    issues.push(
      `Primary Text zu lang: ${primaryText.length}/${adFormat.primaryTextMaxChars} Zeichen`
    );
    fixes.primaryText = truncateAtWord(primaryText, adFormat.primaryTextMaxChars);
  }

  // Check for empty text
  if (!headline.trim()) {
    issues.push("Headline darf nicht leer sein");
  }
  if (!primaryText.trim()) {
    issues.push("Primary Text darf nicht leer sein");
  }

  return {
    valid: issues.length === 0,
    issues,
    fixes,
  };
}

/**
 * Validate image buffer against ad format specs.
 * Checks dimensions, aspect ratio, and file size.
 */
export function validateImageForMeta(
  imageBuffer: Buffer,
  adFormat: AdFormatSpec
): ImageValidationResult {
  const issues: string[] = [];
  const fileSizeMb = imageBuffer.byteLength / (1024 * 1024);

  // File size check
  if (fileSizeMb > adFormat.maxFileSizeMb) {
    issues.push(
      `Bildgröße ${fileSizeMb.toFixed(1)}MB überschreitet Limit von ${adFormat.maxFileSizeMb}MB`
    );
  }

  // Try to read image dimensions from PNG/JPEG headers
  const dimensions = getImageDimensions(imageBuffer);
  if (!dimensions) {
    issues.push("Bilddimensionen konnten nicht gelesen werden");
    return {
      valid: false,
      issues,
      width: 0,
      height: 0,
      aspectRatio: "unknown",
      fileSizeMb,
      needsResize: false,
    };
  }

  const { width, height } = dimensions;

  // Minimum dimensions (Meta requires at least 600x600 for Feed)
  if (width < 600 || height < 600) {
    issues.push(
      `Bild zu klein: ${width}x${height}px (Minimum: 600x600px)`
    );
  }

  // Aspect ratio validation
  const actualRatio = width / height;
  const actualRatioStr = simplifyRatio(width, height);
  const allowedRatios: string[] = JSON.parse(adFormat.aspectRatios || "[]");

  let ratioMatch = false;
  let closestResolution: { width: number; height: number } | undefined;

  if (allowedRatios.length > 0) {
    for (const ratio of allowedRatios) {
      const [w, h] = ratio.split(":").map(Number);
      const targetRatio = w / h;
      // Allow 5% tolerance for aspect ratio matching
      if (Math.abs(actualRatio - targetRatio) / targetRatio < 0.05) {
        ratioMatch = true;
        break;
      }
    }

    if (!ratioMatch) {
      issues.push(
        `Seitenverhältnis ${actualRatioStr} nicht optimal. Empfohlen: ${allowedRatios.join(", ")}`
      );

      // Suggest closest allowed resolution
      const targetRatios = allowedRatios.map((r) => {
        const [w, h] = r.split(":").map(Number);
        return { ratio: w / h, label: r };
      });

      // Find closest ratio
      let minDiff = Infinity;
      let bestRatio = targetRatios[0];
      for (const tr of targetRatios) {
        const diff = Math.abs(actualRatio - tr.ratio);
        if (diff < minDiff) {
          minDiff = diff;
          bestRatio = tr;
        }
      }

      // Suggest resolution maintaining the target ratio
      const suggestedWidth = Math.min(width, 1080);
      const suggestedHeight = Math.round(suggestedWidth / bestRatio.ratio);
      closestResolution = { width: suggestedWidth, height: suggestedHeight };
    }
  }

  const needsResize =
    !ratioMatch ||
    width < 600 ||
    height < 600 ||
    fileSizeMb > adFormat.maxFileSizeMb;

  return {
    valid: issues.length === 0,
    issues,
    width,
    height,
    aspectRatio: actualRatioStr,
    fileSizeMb,
    needsResize,
    suggestedResolution: closestResolution,
  };
}

/**
 * Full creative validation: text + image.
 */
export function validateCreativeForMeta(
  creative: {
    headline: string;
    primaryText: string;
    imageBuffer?: Buffer;
  },
  adFormat: AdFormatSpec
): CreativeValidationResult {
  const textValidation = validateCreativeText(
    creative.headline,
    creative.primaryText,
    adFormat
  );

  let imageValidation: ImageValidationResult | null = null;
  if (creative.imageBuffer) {
    imageValidation = validateImageForMeta(creative.imageBuffer, adFormat);
  }

  const allIssues = [
    ...textValidation.issues,
    ...(imageValidation?.issues || []),
  ];

  return {
    valid: allIssues.length === 0,
    textValidation,
    imageValidation,
    allIssues,
  };
}

// ── Helper Functions ──

/**
 * Truncate text at the nearest word boundary.
 */
function truncateAtWord(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;

  // Reserve space for ellipsis
  const truncated = text.slice(0, maxLength - 1);
  const lastSpace = truncated.lastIndexOf(" ");

  if (lastSpace > maxLength * 0.7) {
    return truncated.slice(0, lastSpace) + "…";
  }

  return truncated + "…";
}

/**
 * Simplify width/height to a ratio string (e.g., "1:1", "4:5").
 */
function simplifyRatio(width: number, height: number): string {
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const divisor = gcd(width, height);
  const w = width / divisor;
  const h = height / divisor;

  // Try to match common ratios
  const ratio = width / height;
  const commonRatios: [number, string][] = [
    [1, "1:1"],
    [4 / 5, "4:5"],
    [9 / 16, "9:16"],
    [16 / 9, "16:9"],
    [1.91, "1.91:1"],
  ];

  for (const [target, label] of commonRatios) {
    if (Math.abs(ratio - target) < 0.02) return label;
  }

  return `${w}:${h}`;
}

/**
 * Read image dimensions from PNG or JPEG headers without external dependencies.
 */
function getImageDimensions(
  buffer: Buffer
): { width: number; height: number } | null {
  // PNG: bytes 16-23 contain width and height as 4-byte big-endian integers
  if (
    buffer.length >= 24 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    const width = buffer.readUInt32BE(16);
    const height = buffer.readUInt32BE(20);
    return { width, height };
  }

  // JPEG: search for SOF0 marker (0xFF 0xC0) or SOF2 (0xFF 0xC2)
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xd8) {
    let offset = 2;
    while (offset < buffer.length - 8) {
      if (buffer[offset] !== 0xff) {
        offset++;
        continue;
      }
      const marker = buffer[offset + 1];
      // SOF0, SOF1, SOF2
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        const height = buffer.readUInt16BE(offset + 5);
        const width = buffer.readUInt16BE(offset + 7);
        return { width, height };
      }
      // Skip to next marker
      const length = buffer.readUInt16BE(offset + 2);
      offset += 2 + length;
    }
  }

  return null;
}
