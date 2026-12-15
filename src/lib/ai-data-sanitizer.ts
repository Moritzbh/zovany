/**
 * AI Data Sanitization Layer
 *
 * Strips personal data (PII) from all prompts before sending to external AI providers
 * (Manus, Nano Banana). Only Vertex AI (Gemini) is allowed to process raw/personal data.
 *
 * Detects and removes:
 * - Email addresses
 * - Phone numbers
 * - Street addresses (German format)
 * - IP addresses
 * - UUIDs / internal IDs
 * - Named individuals (from imprint, team pages, testimonials)
 *
 * Strips website scraping artifacts:
 * - Imprint / legal page content
 * - Team member names and bios
 * - Testimonials with names
 *
 * If personal data is detected after sanitization attempt → BLOCKS the request.
 */

// ── PII Detection Patterns ──

const EMAIL_REGEX = /[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g;

const PHONE_REGEX =
  /(?:\+?\d{1,4}[\s\-./]?)?(?:\(?\d{1,5}\)?[\s\-./]?)?\d{2,5}[\s\-./]?\d{2,5}[\s\-./]?\d{0,5}/g;

// Stricter phone filter: only match sequences that look like real phone numbers (7+ digits)
function isLikelyPhone(match: string): boolean {
  const digitsOnly = match.replace(/\D/g, "");
  return digitsOnly.length >= 7 && digitsOnly.length <= 15;
}

const IP_REGEX = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;

// UUID pattern (common for internal IDs)
const UUID_REGEX =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

// CUID pattern (Prisma default IDs like clx1234...)
const CUID_REGEX = /\b(?:cl|cm|cn)[a-z0-9]{20,30}\b/g;

// German address patterns (street + house number)
const GERMAN_ADDRESS_REGEX =
  /(?:[A-ZÄÖÜ][a-zäöüß]+(?:straße|str\.|weg|gasse|platz|allee|ring|damm|ufer|steig|pfad))\s+\d{1,4}[a-zA-Z]?(?:\s*,?\s*\d{5}\s+[A-ZÄÖÜ][a-zäöüß]+)?/g;

// Postal code + city
const POSTAL_CITY_REGEX = /\b\d{5}\s+[A-ZÄÖÜ][a-zäöüß]{2,}\b/g;

// ── Website Scraping Sections to Strip ──

const LEGAL_SECTION_MARKERS = [
  // German
  "impressum",
  "datenschutz",
  "datenschutzerklärung",
  "nutzungsbedingungen",
  "agb",
  "allgemeine geschäftsbedingungen",
  "haftungsausschluss",
  "rechtliche hinweise",
  "verantwortlich im sinne",
  "angaben gemäß",
  "handelsregister",
  "ust-idnr",
  "ust-id",
  "steuernummer",
  "geschäftsführer",
  "geschäftsführerin",
  "vertretungsberechtigter",
  // English
  "imprint",
  "legal notice",
  "privacy policy",
  "terms of service",
  "terms and conditions",
  "terms of use",
];

const TEAM_SECTION_MARKERS = [
  "unser team",
  "über uns",
  "das team",
  "team mitglieder",
  "ansprechpartner",
  "kontaktperson",
  "geschäftsleitung",
  "vorstand",
  "our team",
  "about us",
  "meet the team",
  "leadership",
  "management",
];

const TESTIMONIAL_MARKERS = [
  "kundenstimmen",
  "referenzen",
  "das sagen unsere kunden",
  "erfahrungsberichte",
  "bewertungen",
  "testimonials",
  "reviews",
  "what our clients say",
  "customer stories",
];

// ── Core Sanitization ──

export interface SanitizationResult {
  sanitizedText: string;
  piiDetected: boolean;
  removedItems: string[];
  blocked: boolean;
}

/**
 * Sanitize text before sending to external (non-Vertex) AI providers.
 * Removes PII, legal sections, team info, and testimonials with names.
 */
export function sanitizeForExternalAI(text: string): SanitizationResult {
  const removedItems: string[] = [];
  let sanitized = text;

  // Step 1: Strip entire legal/imprint sections from crawled content
  sanitized = stripSectionsByMarkers(sanitized, LEGAL_SECTION_MARKERS, removedItems);

  // Step 2: Strip team sections
  sanitized = stripSectionsByMarkers(sanitized, TEAM_SECTION_MARKERS, removedItems);

  // Step 3: Strip testimonial sections
  sanitized = stripSectionsByMarkers(sanitized, TESTIMONIAL_MARKERS, removedItems);

  // Step 4: Replace emails
  sanitized = sanitized.replace(EMAIL_REGEX, (match) => {
    removedItems.push(`email:${match}`);
    return "[EMAIL_ENTFERNT]";
  });

  // Step 5: Replace phone numbers
  sanitized = sanitized.replace(PHONE_REGEX, (match) => {
    if (!isLikelyPhone(match)) return match;
    removedItems.push(`phone:${match.trim()}`);
    return "[TELEFON_ENTFERNT]";
  });

  // Step 6: Replace IP addresses
  sanitized = sanitized.replace(IP_REGEX, (match) => {
    // Skip version-like patterns (e.g., "1.0.0.0" in user agents)
    if (/^[012]\.\d+\.\d+\.\d+$/.test(match)) return match;
    removedItems.push(`ip:${match}`);
    return "[IP_ENTFERNT]";
  });

  // Step 7: Replace UUIDs and CUIDs (internal IDs)
  sanitized = sanitized.replace(UUID_REGEX, (match) => {
    removedItems.push(`uuid:${match.substring(0, 8)}...`);
    return "[ID_ENTFERNT]";
  });
  sanitized = sanitized.replace(CUID_REGEX, (match) => {
    removedItems.push(`cuid:${match.substring(0, 8)}...`);
    return "[ID_ENTFERNT]";
  });

  // Step 8: Replace German addresses
  sanitized = sanitized.replace(GERMAN_ADDRESS_REGEX, (match) => {
    removedItems.push(`address:${match}`);
    return "[ADRESSE_ENTFERNT]";
  });

  // Step 9: Replace standalone postal code + city patterns
  sanitized = sanitized.replace(POSTAL_CITY_REGEX, (match) => {
    removedItems.push(`postal:${match}`);
    return "[ORT_ENTFERNT]";
  });

  // Step 10: Final PII check — if emails or phones still detected, block
  const residualEmails = sanitized.match(EMAIL_REGEX) || [];
  const residualPhones = (sanitized.match(PHONE_REGEX) || []).filter(isLikelyPhone);
  const blocked = residualEmails.length > 0 || residualPhones.length > 0;

  // Clean up multiple blank lines from stripped sections
  sanitized = sanitized.replace(/\n{3,}/g, "\n\n");

  return {
    sanitizedText: sanitized.trim(),
    piiDetected: removedItems.length > 0,
    removedItems,
    blocked,
  };
}

/**
 * Strip sections that match any of the given marker keywords.
 * Handles common patterns: headings, labeled sections, and block content.
 */
function stripSectionsByMarkers(
  text: string,
  markers: string[],
  removedItems: string[]
): string {
  let result = text;

  for (const marker of markers) {
    // Pattern: Match heading-like lines containing the marker and following content
    // until the next heading or double newline + uppercase heading
    const escapedMarker = marker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    // Match "### Impressum" or "IMPRESSUM" or "Impressum:" style headings
    // and everything until next heading of same or higher level
    const sectionRegex = new RegExp(
      `(?:^|\\n)(?:#{1,6}\\s*)?(?:[\\d.]*\\s*)?${escapedMarker}[^\\n]*\\n(?:(?!(?:^|\\n)(?:#{1,6}\\s|[A-ZÄÖÜ]{3,}\\s))[^\\n]*\\n?)*`,
      "gi"
    );

    const matches = result.match(sectionRegex);
    if (matches) {
      for (const match of matches) {
        removedItems.push(`section:${marker}`);
        result = result.replace(match, "\n[ABSCHNITT_ENTFERNT]\n");
      }
    }
  }

  return result;
}

/**
 * Validate that text is safe to send to external AI.
 * Returns true if clean, throws if PII detected and blocking is enabled.
 */
export function assertNoPersonalData(text: string): void {
  const emails = text.match(EMAIL_REGEX) || [];
  const phones = (text.match(PHONE_REGEX) || []).filter(isLikelyPhone);

  if (emails.length > 0 || phones.length > 0) {
    const details = [
      ...emails.map((e) => `Email: ${e}`),
      ...phones.map((p) => `Telefon: ${p}`),
    ].join(", ");

    throw new PiiBlockedError(
      `Personenbezogene Daten in KI-Anfrage erkannt: ${details}. ` +
        `Externe KI-Anfrage blockiert. Nur Vertex AI darf personenbezogene Daten verarbeiten.`
    );
  }
}

/**
 * Error thrown when PII is detected in a prompt destined for external AI.
 */
export class PiiBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PiiBlockedError";
  }
}

/**
 * Sanitize and validate a prompt for external AI providers.
 * This is the main entry point — use this before every Manus/NanoBanana call.
 *
 * @returns sanitized text, safe to send externally
 * @throws PiiBlockedError if residual PII is detected after sanitization
 */
export function sanitizeExternalPrompt(prompt: string): string {
  const result = sanitizeForExternalAI(prompt);

  if (result.removedItems.length > 0) {
    console.log(
      `[AI-Sanitizer] ${result.removedItems.length} PII-Elemente entfernt:`,
      result.removedItems.map((i) => i.split(":")[0]).join(", ")
    );
  }

  if (result.blocked) {
    throw new PiiBlockedError(
      "Personenbezogene Daten konnten nicht vollständig entfernt werden. " +
        "Externe KI-Anfrage blockiert. Nur Vertex AI darf personenbezogene Daten verarbeiten."
    );
  }

  return result.sanitizedText;
}
