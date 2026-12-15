import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Parse an agency logo from the DB (stored as JSON array of FileData objects)
 * and return the base64 data URI, or null if invalid/empty.
 */
export function parseAgencyLogo(logo: string | null | undefined): string | null {
  if (!logo) return null;
  try {
    const parsed = JSON.parse(logo);
    if (Array.isArray(parsed) && parsed.length > 0 && parsed[0].data) {
      return parsed[0].data; // base64 data URI like "data:image/png;base64,..."
    }
    return null;
  } catch {
    // If it's already a plain URL or data URI, return as-is
    if (logo.startsWith("data:") || logo.startsWith("http")) {
      return logo;
    }
    return null;
  }
}

/**
 * Pick the right agency logo variant for the given background.
 * Falls back: if only one variant exists, use it (with CSS invert as last resort).
 */
export function pickAgencyLogo(
  logo: string | null | undefined,
  logoDark: string | null | undefined,
  variant: "light" | "dark"
): { src: string; needsInvert: boolean } | null {
  const lightLogo = parseAgencyLogo(logo);
  const darkLogo = parseAgencyLogo(logoDark);

  if (variant === "dark") {
    // Dark background → prefer dark logo (white/bright), fallback to light with invert
    if (darkLogo) return { src: darkLogo, needsInvert: false };
    if (lightLogo) return { src: lightLogo, needsInvert: true };
    return null;
  } else {
    // Light background → prefer light logo (dark), fallback to dark with invert
    if (lightLogo) return { src: lightLogo, needsInvert: false };
    if (darkLogo) return { src: darkLogo, needsInvert: true };
    return null;
  }
}
