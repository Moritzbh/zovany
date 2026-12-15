/**
 * Zovany Product Capability Registry — Single Source of Truth
 *
 * This file defines ALL product capabilities of Zovany.
 * Every frontend surface (landing page, agency dashboard, client portal,
 * onboarding) should reference this registry when describing features.
 *
 * When a capability changes → update here first → then sync frontend surfaces.
 *
 * Used by:
 * - Feature Sync Agent (.claude/agents/feature-sync-agent.md)
 * - Landing page sections
 * - Dashboard feature descriptions
 * - Onboarding flows
 * - Documentation
 */

// ─── Types ────────────────────────────────────────────────────────────────────

export type CapabilityStatus = "active" | "beta" | "internal";

export type CapabilitySurface =
  | "landingpage"
  | "agency_dashboard"
  | "client_dashboard"
  | "onboarding";

export type CapabilityCategory =
  | "analysis"
  | "strategy"
  | "creative"
  | "optimization"
  | "integrations"
  | "infrastructure"
  | "reporting";

export interface ProductCapability {
  /** Unique key for this capability */
  key: string;
  /** Display name */
  name: string;
  /** Current status */
  status: CapabilityStatus;
  /** Which surfaces should show this capability */
  surfaces: CapabilitySurface[];
  /** Public-facing description (German) */
  publicDescription: string;
  /** Category for grouping */
  category: CapabilityCategory;
  /** Internal notes (not shown to users) */
  internalNotes?: string;
}

// ─── Integration Registry ─────────────────────────────────────────────────────

export type IntegrationProvisionModel = "platform" | "per_client";

export interface IntegrationEntry {
  /** Unique key */
  key: string;
  /** Display name */
  name: string;
  /** How this integration is provisioned */
  provisionModel: IntegrationProvisionModel;
  /** What it does */
  purpose: string;
  /** Does the agency need their own API key? */
  agencyNeedsApiKey: false;
  /** Does each end client need a connection? */
  clientNeedsConnection: boolean;
  /** Public description (German) */
  publicDescription: string;
}

/**
 * All AI/external integrations and how they are provisioned.
 *
 * RULE: Agencies do NOT need their own API keys for platform-level integrations.
 * Only Meta API requires a per-client connection.
 */
export const integrations: IntegrationEntry[] = [
  {
    key: "manus",
    name: "Manus AI",
    provisionModel: "platform",
    purpose: "Autonomous research, trend analysis, competitor analysis",
    agencyNeedsApiKey: false,
    clientNeedsConnection: false,
    publicDescription:
      "Autonome Recherche und Analyse – zentral über Zovany bereitgestellt.",
  },
  {
    key: "gemini_flash",
    name: "Gemini Flash",
    provisionModel: "platform",
    purpose: "Fast text generation, strategy development, creative copy",
    agencyNeedsApiKey: false,
    clientNeedsConnection: false,
    publicDescription:
      "Schnelle Textgenerierung für Strategien und Creatives – zentral integriert.",
  },
  {
    key: "nanobanana",
    name: "Nano Banana",
    provisionModel: "platform",
    purpose: "AI image generation for ad creatives",
    agencyNeedsApiKey: false,
    clientNeedsConnection: false,
    publicDescription:
      "KI-Bildgenerierung für Werbe-Creatives – zentral bereitgestellt.",
  },
  {
    key: "openai",
    name: "OpenAI",
    provisionModel: "platform",
    purpose: "Text generation, embeddings, analysis support",
    agencyNeedsApiKey: false,
    clientNeedsConnection: false,
    publicDescription:
      "Textgenerierung und Analyse-Unterstützung – zentral integriert.",
  },
  {
    key: "meta_api",
    name: "Meta API",
    provisionModel: "per_client",
    purpose: "Campaign deployment, performance tracking, ad management",
    agencyNeedsApiKey: false,
    clientNeedsConnection: true,
    publicDescription:
      "Kampagnen-Deployment und Performance-Tracking – pro Endkunde verbunden.",
  },
];

// ─── Product Capabilities ─────────────────────────────────────────────────────

export const productCapabilities: ProductCapability[] = [
  // ── Analysis ────────────────────────────────────────────────────────────────
  {
    key: "website_analysis",
    name: "Website-Analyse",
    status: "active",
    surfaces: ["landingpage", "agency_dashboard", "client_dashboard", "onboarding"],
    publicDescription:
      "Automatische Analyse der Kundenwebsite: Farbpalette, Tonalität, Markenwerte und Bildsprache werden erfasst und in einen Brand Styleguide überführt.",
    category: "analysis",
  },
  {
    key: "competitor_analysis",
    name: "Wettbewerbsanalyse",
    status: "active",
    surfaces: ["landingpage", "agency_dashboard"],
    publicDescription:
      "Automatische Identifikation und tiefgehende Analyse relevanter Wettbewerber inkl. SWOT-Analyse und Differenzierungspotenziale.",
    category: "analysis",
    internalNotes: "Results feed into strategy view in client portal, no dedicated portal page needed.",
  },
  {
    key: "market_analysis",
    name: "Markt- & Trendrecherche",
    status: "active",
    surfaces: ["landingpage", "agency_dashboard", "onboarding"],
    publicDescription:
      "Regelmäßige Recherche aktueller Branchentrends, viraler Hooks und relevanter News mit Werbe-Potenzial.",
    category: "analysis",
    internalNotes: "Results feed into strategy view in client portal, no dedicated portal page needed.",
  },

  // ── Strategy ────────────────────────────────────────────────────────────────
  {
    key: "strategy_development",
    name: "Strategieentwicklung",
    status: "active",
    surfaces: ["landingpage", "agency_dashboard", "client_dashboard"],
    publicDescription:
      "Datenbasierte Social-Media-Strategie mit Zielgruppenanalyse, Kanalstrategie, Content-Kalender und KPI-Definition.",
    category: "strategy",
  },

  // ── Creative ────────────────────────────────────────────────────────────────
  {
    key: "creative_generation",
    name: "Creative-Erstellung",
    status: "active",
    surfaces: ["landingpage", "agency_dashboard", "client_dashboard"],
    publicDescription:
      "Automatische Erstellung kompletter Werbemittel – Texte, Hooks, Visuals und Format-Varianten basierend auf Performance-Daten und aktuellen Trends.",
    category: "creative",
  },
  {
    key: "image_generation",
    name: "Bild-Generierung",
    status: "active",
    surfaces: ["landingpage", "agency_dashboard", "client_dashboard"],
    publicDescription:
      "KI-generierte Werbebilder im Markenstil des Kunden, format-spezifisch für Feed, Story und Reel.",
    category: "creative",
  },
  {
    key: "hook_copy_development",
    name: "Hook- & Copy-Entwicklung",
    status: "active",
    surfaces: ["landingpage", "agency_dashboard"],
    publicDescription:
      "Erstellung von Hooks, Headlines und Werbetexten basierend auf echten Gewinner-Mustern.",
    category: "creative",
  },

  {
    key: "video_management",
    name: "Video-Management",
    status: "active",
    surfaces: ["landingpage", "agency_dashboard", "client_dashboard"],
    publicDescription:
      "Video-Upload, Cloud-Import (Google Drive, Dropbox), KI-Analyse und automatisches Deployment als Meta Video-Ads inkl. Reels, Stories und Feed Videos.",
    category: "creative",
  },
  {
    key: "video_analysis",
    name: "Video-KI-Analyse",
    status: "active",
    surfaces: ["agency_dashboard"],
    publicDescription:
      "Automatische Analyse von Werbevideos: Brand-Fit, Hook-Stärke, Zielgruppen-Match und Verbesserungsvorschläge durch Gemini Flash.",
    category: "creative",
    internalNotes: "Uses Gemini 2.0 Flash with video input for content analysis.",
  },

  // ── Optimization ────────────────────────────────────────────────────────────
  {
    key: "campaign_deployment",
    name: "Kampagnen-Deployment",
    status: "active",
    surfaces: ["landingpage", "agency_dashboard"],
    publicDescription:
      "Automatisches Deployment fertiger Creatives als Meta-Kampagnen inkl. Funnel-Zuordnung und Budget-Verteilung.",
    category: "optimization",
  },
  {
    key: "performance_tracking",
    name: "Performance-Tracking",
    status: "active",
    surfaces: ["landingpage", "agency_dashboard", "client_dashboard"],
    publicDescription:
      "Automatische Synchronisation und Analyse aller Kampagnen-Daten mit 17+ Metriken und kausaler Performance-Analyse.",
    category: "optimization",
  },
  {
    key: "autonomous_optimization",
    name: "Autonome Optimierung",
    status: "active",
    surfaces: ["landingpage", "agency_dashboard"],
    publicDescription:
      "Datenbasierte automatische Entscheidungen: Underperformer pausieren, Top-Performer skalieren, Creative Fatigue erkennen.",
    category: "optimization",
  },

  // ── Reporting ───────────────────────────────────────────────────────────────
  {
    key: "daily_standup",
    name: "Täglicher Standup-Report",
    status: "active",
    surfaces: ["agency_dashboard"],
    publicDescription:
      "Tägliche Zusammenfassung aller Kampagnen-Erkenntnisse und Performance-Entwicklungen.",
    category: "reporting",
  },
  {
    key: "weekly_insight",
    name: "Wöchentliche Insights",
    status: "active",
    surfaces: ["agency_dashboard"],
    publicDescription:
      "Wöchentliche strategische Empfehlungen basierend auf aggregierten Performance-Daten.",
    category: "reporting",
  },

  // ── Infrastructure ──────────────────────────────────────────────────────────
  {
    key: "client_brain",
    name: "Client Brain",
    status: "active",
    surfaces: ["landingpage", "agency_dashboard", "onboarding"],
    publicDescription:
      "Dediziertes AI-Gedächtnis pro Kunde: speichert Markenkontext, Creative Learnings und Performance-Signale in einer isolierten, lernenden Instanz.",
    category: "infrastructure",
    internalNotes: "Not shown to end clients — they should not know AI is involved.",
  },
  {
    key: "intelligence_core",
    name: "Intelligence Core",
    status: "active",
    surfaces: ["landingpage", "agency_dashboard"],
    publicDescription:
      "Plattformweites Lernsystem: erkennt Muster über alle Agenturen und Kunden hinweg und optimiert Strategien, Benchmarks und Creative-Logik kontinuierlich.",
    category: "infrastructure",
  },
  {
    key: "centralized_ai_infrastructure",
    name: "Zentrale KI-Infrastruktur",
    status: "active",
    surfaces: ["landingpage", "agency_dashboard", "onboarding"],
    publicDescription:
      "Alle KI-Dienste (Manus, Gemini Flash, Nano Banana) laufen zentral über Zovany. Keine eigenen API-Keys nötig — transparente Token-Abrechnung.",
    category: "infrastructure",
  },
  {
    key: "whitelabel",
    name: "White-Label",
    status: "internal",
    surfaces: ["landingpage", "agency_dashboard", "onboarding"],
    publicDescription:
      "Das Endkunden-Portal kann vollständig im Branding der Agentur betrieben werden.",
    category: "infrastructure",
    internalNotes:
      "Ausgeblendet seit 24.09.2026 (E-Com-Fokus), Code und Daten bleiben. Schalter CLIENT_PORTAL_ENABLED in src/config/features.ts (Env NEXT_PUBLIC_CLIENT_PORTAL_ENABLED=true). Ohne Portal ist die Agentur-Freigabe endgültig.",
  },

  // ── Reporting: AI Cost Tracking ──────────────────────────────────────────────
  {
    key: "ai_cost_tracking",
    name: "KI-Kostenübersicht",
    status: "active",
    surfaces: ["agency_dashboard"],
    publicDescription:
      "Detaillierte Aufschlüsselung aller KI-Kosten pro Kunde und Anbieter mit historischem Kostenverlauf und Monatsvergleich.",
    category: "reporting",
    internalNotes: "Tracks Gemini, Manus, and NanoBanana usage per client and agency. Agency-only feature.",
  },

  // ── Reporting: Funnel-Tabelle (Tracking Sheet) ──────────────────────────────
  {
    key: "tracking_sheet",
    name: "Funnel-Tabelle",
    status: "beta",
    surfaces: ["agency_dashboard"],
    publicDescription:
      "Tägliches Funnel-Tracking im Excel-Stil: Shopify- und Meta-Zahlen je Tag, Wochen- und Monatssummen und die Abweichung zwischen Meta und Shopify. Befüllt sich aus dem Tagesreport, jede Zelle lässt sich von Hand überschreiben.",
    category: "reporting",
    internalNotes:
      "Under /tagesreport, tab 'Funnel-Tabelle'. Layout 1:1 IRON Funnel Performance Sheet (MER), German column labels, template names as header tooltips. Auto values from DailyReport (META_SHOPIFY), manual overrides in TrackingSheetDay, header per month in TrackingSheetMonth. Agency-only, not in the portal.",
  },

  // ── Reporting: UTM der Bestellung als Meta-Beleg ────────────────────────────
  {
    key: "tagesreport_bestell_utm",
    name: "UTM der Bestellung als Meta-Beleg",
    status: "beta",
    surfaces: ["agency_dashboard"],
    publicDescription:
      "Der Tagesreport zählt einen Kauf auch dann als Meta-Kauf, wenn weder Meta noch die Attribution ihn zuordnen, die Bestellung aber die UTM einer Meta-Anzeige trägt. Quelle: Shopify direkt oder Klaviyo; übernommen werden nur Bestellnummer und UTM-Werte, der Rest des Kauf-Ereignisses wird sofort verworfen.",
    category: "reporting",
    internalNotes:
      "Order note attributes (_ppuh_utm_* or utm_*) via Shopify customAttributes or Klaviyo Placed Order ($extra.note_attributes). KlaviyoConnection per client (encrypted private key, metrics:read and events:read). Fourth source after Venon, Meta click match and Shopify journey, Zuordnung bestell_utm. Klaviyo returns the full event, only order number and UTM are kept, nothing of it is stored; key must be pk_ and must get 403 on profiles and lists. Access logged as KLAVIYO_DATA_ACCESS. Since 15.09.2026.",
  },

  // ── Reporting: Profitabilität je Kampagne, Anzeigengruppe und Anzeige ──────
  {
    key: "profitabilitaet_kampagnenbaum",
    name: "Profitabilität je Kampagne",
    status: "beta",
    surfaces: ["agency_dashboard", "client_dashboard"],
    publicDescription:
      "Die Profitabilität schlüsselt Spend, Conversions, CPA, DB2 und Marge nach Kampagne, Anzeigengruppe und Anzeige auf und zeigt, welche Kampagne das Ergebnis trägt und welche es runterzieht, dazu DB2 je Kampagne und Kalenderwoche. Die Summe aller Zeilen ist immer die Bilanz.",
    category: "reporting",
    internalNotes:
      "Fields baum and kampagnenWochen in the Profitabilitaet response, summed from the ads of the stored DailyReports (META_SHOPIFY), conversions = ad.conversions ?? venonBestellungen, DB2 = DB1 minus spend, sorted by DB2. A rest row carries the difference to the period and week totals (orders without a unique ad, corrections in the day total), so rows always add up to the blended total. Same view in agency and portal. Since 16.09.2026.",
  },

  // ── Integrations ────────────────────────────────────────────────────────────
  {
    key: "meta_integration",
    name: "Meta-Integration",
    status: "active",
    surfaces: ["landingpage", "agency_dashboard", "onboarding"],
    publicDescription:
      "Direkte Anbindung an Meta (Facebook/Instagram) für Kampagnen-Deployment und Performance-Tracking. Einzige Verbindung, die pro Endkunde eingerichtet wird.",
    category: "integrations",
    internalNotes: "Technical detail — not relevant for end clients in their portal.",
  },
];

// ─── Helper Functions ─────────────────────────────────────────────────────────

/** Get capabilities visible on a specific surface */
export function getCapabilitiesForSurface(
  surface: CapabilitySurface
): ProductCapability[] {
  return productCapabilities.filter(
    (cap) => cap.surfaces.includes(surface) && cap.status !== "internal"
  );
}

/** Get capabilities by category */
export function getCapabilitiesByCategory(
  category: CapabilityCategory
): ProductCapability[] {
  return productCapabilities.filter((cap) => cap.category === category);
}

/** Get all platform-level integrations (no agency API key needed) */
export function getPlatformIntegrations(): IntegrationEntry[] {
  return integrations.filter((i) => i.provisionModel === "platform");
}

/** Get per-client integrations */
export function getPerClientIntegrations(): IntegrationEntry[] {
  return integrations.filter((i) => i.provisionModel === "per_client");
}

/** Validate that a capability key exists */
export function isValidCapability(key: string): boolean {
  return productCapabilities.some((cap) => cap.key === key);
}
