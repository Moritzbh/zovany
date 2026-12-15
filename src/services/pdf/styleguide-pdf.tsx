import React from "react";
import {
  Document,
  Page,
  Text,
  View,
  StyleSheet,
} from "@react-pdf/renderer";

// ── Color Palette ──
const C = {
  black: "#0a0a0a",
  darkGray: "#1a1a1a",
  gray: "#4a4a4a",
  medGray: "#6b7280",
  lightGray: "#9ca3af",
  border: "#e5e7eb",
  bgLight: "#f3f4f6",
  bgCard: "#f9fafb",
  white: "#ffffff",
  green: "#059669",
  greenBg: "#ecfdf5",
  red: "#dc2626",
  redBg: "#fef2f2",
  accent: "#2563eb",
  accentLight: "#eff6ff",
};

const s = StyleSheet.create({
  // ── Page layouts ──
  page: { fontFamily: "Helvetica", fontSize: 10, color: C.darkGray, backgroundColor: C.white },
  pageInner: { paddingHorizontal: 50, paddingTop: 50, paddingBottom: 70 },

  // ── Cover ──
  coverPage: { fontFamily: "Helvetica", backgroundColor: C.black, color: C.white, justifyContent: "space-between", padding: 0 },
  coverTopBar: { height: 6, backgroundColor: C.accent },
  coverContent: { flex: 1, justifyContent: "center", paddingHorizontal: 60 },
  coverLabel: { fontSize: 11, letterSpacing: 4, color: C.lightGray, marginBottom: 20, textTransform: "uppercase" as const },
  coverTitle: { fontSize: 44, fontFamily: "Helvetica-Bold", lineHeight: 1.1, marginBottom: 12 },
  coverSubtitle: { fontSize: 16, color: C.lightGray, lineHeight: 1.5, maxWidth: 380 },
  coverFooter: { paddingHorizontal: 60, paddingBottom: 40, flexDirection: "row", justifyContent: "space-between" },
  coverFooterText: { fontSize: 9, color: C.medGray },

  // ── Section Title Pages ──
  sectionPage: { fontFamily: "Helvetica", backgroundColor: C.bgLight, justifyContent: "center", paddingHorizontal: 60 },
  sectionNumber: { fontSize: 64, fontFamily: "Helvetica-Bold", color: C.border, marginBottom: 8 },
  sectionTitle: { fontSize: 32, fontFamily: "Helvetica-Bold", color: C.darkGray, marginBottom: 12 },
  sectionDesc: { fontSize: 13, color: C.medGray, lineHeight: 1.6, maxWidth: 400 },

  // ── Content Styles ──
  heading: { fontSize: 22, fontFamily: "Helvetica-Bold", color: C.black, marginBottom: 16, marginTop: 28 },
  heading2: { fontSize: 16, fontFamily: "Helvetica-Bold", color: C.darkGray, marginBottom: 10, marginTop: 20 },
  heading3: { fontSize: 12, fontFamily: "Helvetica-Bold", color: C.gray, marginBottom: 6, marginTop: 14 },
  label: { fontSize: 9, fontFamily: "Helvetica-Bold", color: C.medGray, textTransform: "uppercase" as const, letterSpacing: 2, marginBottom: 8 },
  bodyText: { fontSize: 10, lineHeight: 1.7, color: C.gray, marginBottom: 10 },
  bodyLarge: { fontSize: 12, lineHeight: 1.7, color: C.gray, marginBottom: 12 },
  quote: { fontSize: 14, fontFamily: "Helvetica-Oblique", color: C.darkGray, lineHeight: 1.6, marginBottom: 12, paddingLeft: 16, borderLeftWidth: 3, borderLeftColor: C.accent },

  // ── Cards & Layout ──
  card: { backgroundColor: C.bgCard, borderRadius: 8, padding: 16, marginBottom: 10, borderWidth: 1, borderColor: C.border },
  cardDark: { backgroundColor: C.darkGray, borderRadius: 8, padding: 16, marginBottom: 10 },
  cardTitle: { fontSize: 11, fontFamily: "Helvetica-Bold", marginBottom: 6, color: C.darkGray },
  cardTitleLight: { fontSize: 11, fontFamily: "Helvetica-Bold", marginBottom: 6, color: C.white },
  cardText: { fontSize: 10, color: C.gray, lineHeight: 1.6 },
  cardTextLight: { fontSize: 10, color: C.lightGray, lineHeight: 1.6 },
  row: { flexDirection: "row", gap: 10, marginBottom: 10, flexWrap: "wrap" },
  twoCol: { flexDirection: "row", gap: 16 },
  col: { flex: 1 },

  // ── Color Swatches ──
  colorRow: { flexDirection: "row", gap: 10, marginBottom: 16, flexWrap: "wrap" },
  colorBlock: { width: 90, marginBottom: 8 },
  colorSwatch: { width: 90, height: 60, borderRadius: 8, marginBottom: 6 },
  colorSwatchLarge: { width: "100%", height: 80, borderRadius: 8, marginBottom: 8 },
  colorName: { fontSize: 9, fontFamily: "Helvetica-Bold", color: C.darkGray },
  colorHex: { fontSize: 8, color: C.medGray, marginTop: 2 },
  colorUsage: { fontSize: 8, color: C.lightGray, marginTop: 2 },

  // ── Typography Showcase ──
  fontShowcase: { marginBottom: 14 },
  fontName: { fontSize: 24, fontFamily: "Helvetica-Bold", color: C.darkGray, marginBottom: 4 },
  fontMeta: { fontSize: 9, color: C.medGray },
  typeRow: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: C.border, paddingVertical: 8 },
  typeLabel: { width: 50, fontSize: 9, fontFamily: "Helvetica-Bold", color: C.medGray },
  typeSize: { width: 60, fontSize: 9, color: C.medGray },
  typeWeight: { width: 60, fontSize: 9, color: C.medGray },
  typeUsage: { flex: 1, fontSize: 9, color: C.lightGray },

  // ── Do / Don't ──
  doItem: { flexDirection: "row", gap: 6, marginBottom: 6 },
  doIcon: { fontSize: 10, color: C.green, fontFamily: "Helvetica-Bold", width: 14 },
  dontIcon: { fontSize: 10, color: C.red, fontFamily: "Helvetica-Bold", width: 14 },
  doText: { fontSize: 10, color: C.gray, lineHeight: 1.5, flex: 1 },
  doCard: { backgroundColor: C.greenBg, borderRadius: 8, padding: 14, marginBottom: 8 },
  dontCard: { backgroundColor: C.redBg, borderRadius: 8, padding: 14, marginBottom: 8 },
  doCardTitle: { fontSize: 10, fontFamily: "Helvetica-Bold", color: C.green, marginBottom: 6 },
  dontCardTitle: { fontSize: 10, fontFamily: "Helvetica-Bold", color: C.red, marginBottom: 6 },

  // ── Badge / Tag ──
  badge: { fontSize: 9, backgroundColor: C.bgLight, borderRadius: 4, paddingHorizontal: 8, paddingVertical: 4, color: C.gray, borderWidth: 1, borderColor: C.border },
  badgeAccent: { fontSize: 9, backgroundColor: C.accentLight, borderRadius: 4, paddingHorizontal: 8, paddingVertical: 4, color: C.accent, borderWidth: 1, borderColor: "#bfdbfe" },

  // ── Divider & Footer ──
  divider: { height: 1, backgroundColor: C.border, marginVertical: 20 },
  footer: { position: "absolute", bottom: 30, left: 50, right: 50, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  footerText: { fontSize: 8, color: C.lightGray },
  footerPage: { fontSize: 8, color: C.lightGray },

  // ── Dimension boxes ──
  dimBox: { backgroundColor: C.bgLight, borderRadius: 6, padding: 12, alignItems: "center", flex: 1 },
  dimValue: { fontSize: 18, fontFamily: "Helvetica-Bold", color: C.darkGray },
  dimLabel: { fontSize: 8, color: C.medGray, marginTop: 4 },

  // ── Social Media Cards ──
  socialCard: { backgroundColor: C.bgCard, borderRadius: 8, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: C.border },
  socialTitle: { fontSize: 12, fontFamily: "Helvetica-Bold", color: C.darkGray, marginBottom: 6 },
  socialMeta: { fontSize: 9, color: C.medGray, marginBottom: 4, lineHeight: 1.5 },
  tagRow: { flexDirection: "row", gap: 4, marginTop: 6, flexWrap: "wrap" },
});

// ── Helper Components ──

function Footer({ clientName, pageLabel }: { clientName: string; pageLabel?: string }) {
  return (
    <View style={s.footer}>
      <Text style={s.footerText}>{clientName} — Brand Style Guide</Text>
      <Text style={s.footerPage}>{pageLabel || "Vertraulich"}</Text>
    </View>
  );
}

function SectionDividerPage({ num, title, description }: { num: string; title: string; description: string }) {
  return (
    <Page size="A4" style={s.sectionPage}>
      <Text style={s.sectionNumber}>{num}</Text>
      <Text style={s.sectionTitle}>{title}</Text>
      <Text style={s.sectionDesc}>{description}</Text>
    </Page>
  );
}

function safeParse<T>(str: string | null | undefined): T | null {
  if (!str) return null;
  try { return JSON.parse(str); } catch { return null; }
}

// ── Props ──

interface StyleguidePDFProps {
  clientName: string;
  styleguide: {
    colors: string[];
    colorUsage: string | null;
    colorCombinations?: string | null;
    typography: string;
    toneOfVoice: string;
    toneExamples: string | null;
    voiceDimensions?: string | null;
    addressForm?: string | null;
    genderLanguage?: string | null;
    corporateWording?: string | null;
    brandValues: string[];
    brandValuesDetailed?: string | null;
    brandStory?: string | null;
    brandPersonality: string | null;
    brandArchetype?: string | null;
    brandMission: string | null;
    brandVision: string | null;
    positioning?: string | null;
    targetAudience?: string | null;
    imageryStyle: string | null;
    imageryDosdonts?: string | null;
    graphicElements?: string | null;
    logoUsageGuidelines: string | null;
    dosDonts: string | null;
    socialMediaGuidelines: string | null;
    applicationExamples?: string | null;
  };
}

// ── Main Component ──

export function StyleguidePDF({ clientName, styleguide }: StyleguidePDFProps) {
  const typography = safeParse<{
    headingFont?: string; bodyFont?: string; displayFont?: string; fallbackFont?: string;
    hierarchy?: Record<string, { size: string; weight: string; lineHeight: string; usage?: string }>;
    letterSpacing?: { headlines: string; body: string; uppercase: string };
  }>(styleguide.typography);
  const colorUsage = safeParse<{ hex: string; name: string; rgb?: string; type: string; usage: string; ratio?: string }[]>(styleguide.colorUsage);
  const colorCombinations = safeParse<{ allowed: string[]; forbidden: string[] }>(styleguide.colorCombinations);
  const toneExamples = safeParse<{ dos: { context: string; good: string; explanation?: string }[]; donts: { context: string; bad: string; explanation?: string }[] }>(styleguide.toneExamples);
  const voiceDimensions = safeParse<{ character: string; tone: string; language: string; purpose: string }>(styleguide.voiceDimensions);
  const corporateWording = safeParse<{ preferred: string[]; avoided: string[] }>(styleguide.corporateWording);
  const logoGuidelines = safeParse<{ description: string; type?: string; variations: string[]; minSize?: { print: string; digital: string }; safeZone?: string; backgrounds?: { allowed: string[]; forbidden: string[] }; donts: string[] }>(styleguide.logoUsageGuidelines);
  const dosDonts = safeParse<{ dos: string[]; donts: string[] }>(styleguide.dosDonts);
  const socialMedia = safeParse<Record<string, { style: string; formats: string[]; tone: string; hashtags?: string; frequency?: string }>>(styleguide.socialMediaGuidelines);
  const brandValuesDetailed = safeParse<{ name: string; description: string }[]>(styleguide.brandValuesDetailed);
  const targetAudience = safeParse<{ primary: string; secondary: string }>(styleguide.targetAudience);
  const imageryDosdonts = safeParse<{ dos: string[]; donts: string[] }>(styleguide.imageryDosdonts);
  const applicationExamples = safeParse<{ digital: string; print: string; advertising: string }>(styleguide.applicationExamples);

  const primaryColors = colorUsage?.filter(c => c.type === "primary") || [];
  const secondaryColors = colorUsage?.filter(c => c.type === "secondary") || [];
  const accentColors = colorUsage?.filter(c => c.type === "accent") || [];
  const neutralColors = colorUsage?.filter(c => ["neutral", "background"].includes(c.type)) || [];
  const allColors = colorUsage || styleguide.colors.map(c => ({ hex: c, name: c, type: "", usage: "", rgb: "" }));

  const today = new Date().toLocaleDateString("de-DE", { year: "numeric", month: "long" });

  return (
    <Document>
      {/* ════════════════════════════════════════════════════════════════
          COVER PAGE
       ════════════════════════════════════════════════════════════════ */}
      <Page size="A4" style={s.coverPage}>
        <View style={s.coverTopBar} />
        <View style={s.coverContent}>
          <Text style={s.coverLabel}>Brand Style Guide</Text>
          <Text style={s.coverTitle}>{clientName}</Text>
          <Text style={s.coverSubtitle}>
            Markenhandbuch — Visuelle Identitaet, Tonalitaet und Richtlinien fuer eine konsistente Markenkommunikation.
          </Text>
        </View>
        <View style={s.coverFooter}>
          <Text style={s.coverFooterText}>Erstellt mit Zovany — {today}</Text>
          <Text style={s.coverFooterText}>Vertraulich</Text>
        </View>
      </Page>

      {/* ════════════════════════════════════════════════════════════════
          01 — STRATEGISCHES FUNDAMENT
       ════════════════════════════════════════════════════════════════ */}
      <SectionDividerPage
        num="01"
        title="Strategisches Fundament"
        description="Die Markenidentitaet bildet das Fundament aller Designentscheidungen. Sie beantwortet das Warum hinter der Marke."
      />

      <Page size="A4" style={s.page}>
        <View style={s.pageInner}>
          {styleguide.brandStory && (
            <>
              <Text style={s.label}>Brand Story</Text>
              <Text style={s.quote}>{styleguide.brandStory}</Text>
            </>
          )}

          <View style={s.twoCol}>
            <View style={s.col}>
              {styleguide.brandMission && (
                <View style={s.cardDark}>
                  <Text style={s.cardTitleLight}>Mission</Text>
                  <Text style={s.cardTextLight}>{styleguide.brandMission}</Text>
                </View>
              )}
            </View>
            <View style={s.col}>
              {styleguide.brandVision && (
                <View style={s.cardDark}>
                  <Text style={s.cardTitleLight}>Vision</Text>
                  <Text style={s.cardTextLight}>{styleguide.brandVision}</Text>
                </View>
              )}
            </View>
          </View>

          {styleguide.brandPersonality && (
            <>
              <Text style={s.heading2}>Markenpersoenlichkeit</Text>
              <Text style={s.bodyText}>{styleguide.brandPersonality}</Text>
              {styleguide.brandArchetype && (
                <View style={{ ...s.row, marginTop: 4 }}>
                  <Text style={s.badgeAccent}>Archetyp: {styleguide.brandArchetype}</Text>
                </View>
              )}
            </>
          )}

          {styleguide.positioning && (
            <>
              <Text style={s.heading2}>Positionierung & USP</Text>
              <Text style={s.bodyText}>{styleguide.positioning}</Text>
            </>
          )}
        </View>
        <Footer clientName={clientName} />
      </Page>

      {/* Brand Values & Target Audience */}
      <Page size="A4" style={s.page}>
        <View style={s.pageInner}>
          <Text style={s.heading}>Markenwerte</Text>
          {brandValuesDetailed && brandValuesDetailed.length > 0 ? (
            brandValuesDetailed.map((v, i) => (
              <View key={i} style={s.card}>
                <Text style={s.cardTitle}>{v.name}</Text>
                <Text style={s.cardText}>{v.description}</Text>
              </View>
            ))
          ) : (
            <View style={s.row}>
              {styleguide.brandValues.map((v, i) => (
                <Text key={i} style={s.badge}>{v}</Text>
              ))}
            </View>
          )}

          {targetAudience && (
            <>
              <View style={s.divider} />
              <Text style={s.heading}>Zielgruppen</Text>
              <View style={s.twoCol}>
                <View style={s.col}>
                  <View style={s.card}>
                    <Text style={s.cardTitle}>Primaere Zielgruppe</Text>
                    <Text style={s.cardText}>{targetAudience.primary}</Text>
                  </View>
                </View>
                <View style={s.col}>
                  <View style={s.card}>
                    <Text style={s.cardTitle}>Sekundaere Zielgruppe</Text>
                    <Text style={s.cardText}>{targetAudience.secondary}</Text>
                  </View>
                </View>
              </View>
            </>
          )}
        </View>
        <Footer clientName={clientName} />
      </Page>

      {/* ════════════════════════════════════════════════════════════════
          02 — FARBWELT
       ════════════════════════════════════════════════════════════════ */}
      <SectionDividerPage
        num="02"
        title="Farbwelt"
        description="Die Farbpalette definiert die visuelle Wiedererkennbarkeit der Marke. Sie weckt Emotionen und transportiert Werte."
      />

      <Page size="A4" style={s.page}>
        <View style={s.pageInner}>
          {/* Primary Colors — Large */}
          {primaryColors.length > 0 && (
            <>
              <Text style={s.label}>Primaerfarben</Text>
              <View style={s.colorRow}>
                {primaryColors.map((c, i) => (
                  <View key={i} style={{ width: 140, marginRight: 12, marginBottom: 12 }}>
                    <View style={{ ...s.colorSwatchLarge, backgroundColor: c.hex }} />
                    <Text style={s.colorName}>{c.name}</Text>
                    <Text style={s.colorHex}>{c.hex}{c.rgb ? ` — RGB ${c.rgb}` : ""}</Text>
                    <Text style={s.colorUsage}>{c.usage}</Text>
                  </View>
                ))}
              </View>
            </>
          )}

          {/* Secondary Colors */}
          {secondaryColors.length > 0 && (
            <>
              <Text style={s.label}>Sekundaerfarben</Text>
              <View style={s.colorRow}>
                {secondaryColors.map((c, i) => (
                  <View key={i} style={s.colorBlock}>
                    <View style={{ ...s.colorSwatch, backgroundColor: c.hex }} />
                    <Text style={s.colorName}>{c.name}</Text>
                    <Text style={s.colorHex}>{c.hex}</Text>
                  </View>
                ))}
              </View>
            </>
          )}

          {/* Accent Colors */}
          {accentColors.length > 0 && (
            <>
              <Text style={s.label}>Akzentfarben</Text>
              <View style={s.colorRow}>
                {accentColors.map((c, i) => (
                  <View key={i} style={s.colorBlock}>
                    <View style={{ ...s.colorSwatch, backgroundColor: c.hex }} />
                    <Text style={s.colorName}>{c.name}</Text>
                    <Text style={s.colorHex}>{c.hex}</Text>
                  </View>
                ))}
              </View>
            </>
          )}

          {/* Neutral Colors */}
          {neutralColors.length > 0 && (
            <>
              <Text style={s.label}>Neutrale Farben</Text>
              <View style={s.colorRow}>
                {neutralColors.map((c, i) => (
                  <View key={i} style={s.colorBlock}>
                    <View style={{ ...s.colorSwatch, backgroundColor: c.hex, borderWidth: c.hex.toLowerCase() === "#ffffff" ? 1 : 0, borderColor: C.border }} />
                    <Text style={s.colorName}>{c.name}</Text>
                    <Text style={s.colorHex}>{c.hex}</Text>
                  </View>
                ))}
              </View>
            </>
          )}

          {/* Fallback: show all colors if no type grouping */}
          {primaryColors.length === 0 && secondaryColors.length === 0 && allColors.length > 0 && (
            <>
              <Text style={s.label}>Markenfarben</Text>
              <View style={s.colorRow}>
                {allColors.map((c, i) => (
                  <View key={i} style={s.colorBlock}>
                    <View style={{ ...s.colorSwatch, backgroundColor: c.hex }} />
                    <Text style={s.colorName}>{c.name}</Text>
                    <Text style={s.colorHex}>{c.hex}</Text>
                  </View>
                ))}
              </View>
            </>
          )}

          {/* Color Combinations */}
          {colorCombinations && (
            <>
              <View style={s.divider} />
              <Text style={s.heading2}>Farbkombinationen</Text>
              <View style={s.twoCol}>
                <View style={s.col}>
                  <View style={s.doCard}>
                    <Text style={s.doCardTitle}>Erlaubt</Text>
                    {colorCombinations.allowed?.map((c, i) => (
                      <View key={i} style={s.doItem}>
                        <Text style={s.doIcon}>+</Text>
                        <Text style={s.doText}>{c}</Text>
                      </View>
                    ))}
                  </View>
                </View>
                <View style={s.col}>
                  <View style={s.dontCard}>
                    <Text style={s.dontCardTitle}>Vermeiden</Text>
                    {colorCombinations.forbidden?.map((c, i) => (
                      <View key={i} style={s.doItem}>
                        <Text style={s.dontIcon}>-</Text>
                        <Text style={s.doText}>{c}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              </View>
            </>
          )}
        </View>
        <Footer clientName={clientName} />
      </Page>

      {/* ════════════════════════════════════════════════════════════════
          03 — TYPOGRAFIE
       ════════════════════════════════════════════════════════════════ */}
      <SectionDividerPage
        num="03"
        title="Typografie"
        description="Die Wahl der Schriftarten traegt massgeblich zum Charakter der Marke bei. Typografie vermittelt Persoenlichkeit und Haltung."
      />

      {typography && (
        <Page size="A4" style={s.page}>
          <View style={s.pageInner}>
            {/* Font Showcases */}
            <View style={s.fontShowcase}>
              <Text style={s.label}>Hausschrift (Headlines)</Text>
              <Text style={s.fontName}>{typography.headingFont || "Helvetica"}</Text>
              <Text style={s.fontMeta}>Verwendung: Headlines, Display-Text, praegnante Botschaften</Text>
            </View>

            <View style={s.fontShowcase}>
              <Text style={s.label}>Textschrift (Body)</Text>
              <Text style={s.fontName}>{typography.bodyFont || "Helvetica"}</Text>
              <Text style={s.fontMeta}>Verwendung: Fliesstext, laengere Texte, UI-Elemente</Text>
            </View>

            {typography.displayFont && (
              <View style={s.fontShowcase}>
                <Text style={s.label}>Display / Akzent</Text>
                <Text style={{ ...s.fontName, fontSize: 20 }}>{typography.displayFont}</Text>
                <Text style={s.fontMeta}>Verwendung: Besondere Akzente, dekorative Elemente</Text>
              </View>
            )}

            {typography.fallbackFont && (
              <View style={{ marginTop: 8, marginBottom: 12 }}>
                <Text style={s.fontMeta}>Fallback-Schrift: {typography.fallbackFont}</Text>
              </View>
            )}

            {/* Type Hierarchy Table */}
            {typography.hierarchy && (
              <>
                <View style={s.divider} />
                <Text style={s.heading2}>Typografische Hierarchie</Text>
                <View style={{ ...s.typeRow, borderBottomWidth: 2 }}>
                  <Text style={{ ...s.typeLabel, fontFamily: "Helvetica-Bold" }}>Stufe</Text>
                  <Text style={{ ...s.typeSize, fontFamily: "Helvetica-Bold" }}>Groesse</Text>
                  <Text style={{ ...s.typeWeight, fontFamily: "Helvetica-Bold" }}>Gewicht</Text>
                  <Text style={{ ...s.typeUsage, fontFamily: "Helvetica-Bold" }}>Verwendung</Text>
                </View>
                {Object.entries(typography.hierarchy).map(([level, spec]) => (
                  <View key={level} style={s.typeRow}>
                    <Text style={s.typeLabel}>{level.toUpperCase()}</Text>
                    <Text style={s.typeSize}>{spec.size}</Text>
                    <Text style={s.typeWeight}>{spec.weight}</Text>
                    <Text style={s.typeUsage}>{spec.usage || ""}</Text>
                  </View>
                ))}
              </>
            )}

            {/* Letter Spacing */}
            {typography.letterSpacing && (
              <>
                <View style={{ marginTop: 16 }}>
                  <Text style={s.heading3}>Buchstabenabstand (Tracking)</Text>
                  <View style={s.row}>
                    <Text style={s.badge}>Headlines: {typography.letterSpacing.headlines}</Text>
                    <Text style={s.badge}>Body: {typography.letterSpacing.body}</Text>
                    <Text style={s.badge}>Uppercase: {typography.letterSpacing.uppercase}</Text>
                  </View>
                </View>
              </>
            )}
          </View>
          <Footer clientName={clientName} />
        </Page>
      )}

      {/* ════════════════════════════════════════════════════════════════
          04 — LOGO & VISUELLE MARKE
       ════════════════════════════════════════════════════════════════ */}
      {logoGuidelines && (
        <>
          <SectionDividerPage
            num="04"
            title="Logo & Visuelle Marke"
            description="Das Logo ist das wichtigste visuelle Erkennungsmerkmal. Klare Regeln sichern die konsistente Anwendung."
          />

          <Page size="A4" style={s.page}>
            <View style={s.pageInner}>
              <Text style={s.bodyLarge}>{logoGuidelines.description}</Text>

              {logoGuidelines.type && (
                <View style={{ ...s.row, marginBottom: 16 }}>
                  <Text style={s.badgeAccent}>{logoGuidelines.type}</Text>
                </View>
              )}

              {/* Logo Variations */}
              <Text style={s.heading2}>Variationen</Text>
              <View style={s.row}>
                {logoGuidelines.variations?.map((v, i) => (
                  <Text key={i} style={s.badge}>{v}</Text>
                ))}
              </View>

              {/* Dimensions */}
              {logoGuidelines.minSize && (
                <>
                  <Text style={s.heading2}>Mindestgroessen</Text>
                  <View style={{ ...s.row, gap: 16 }}>
                    <View style={s.dimBox}>
                      <Text style={s.dimValue}>{logoGuidelines.minSize.print}</Text>
                      <Text style={s.dimLabel}>Minimum Print</Text>
                    </View>
                    <View style={s.dimBox}>
                      <Text style={s.dimValue}>{logoGuidelines.minSize.digital}</Text>
                      <Text style={s.dimLabel}>Minimum Digital</Text>
                    </View>
                  </View>
                </>
              )}

              {logoGuidelines.safeZone && (
                <View style={s.card}>
                  <Text style={s.cardTitle}>Schutzraum (Clear Space)</Text>
                  <Text style={s.cardText}>{logoGuidelines.safeZone}</Text>
                </View>
              )}

              {/* Logo Don'ts */}
              {logoGuidelines.donts && logoGuidelines.donts.length > 0 && (
                <>
                  <View style={s.divider} />
                  <Text style={s.heading2}>Verbotene Anwendungen</Text>
                  <View style={s.dontCard}>
                    {logoGuidelines.donts.map((d, i) => (
                      <View key={i} style={s.doItem}>
                        <Text style={s.dontIcon}>X</Text>
                        <Text style={s.doText}>{d}</Text>
                      </View>
                    ))}
                  </View>
                </>
              )}
            </View>
            <Footer clientName={clientName} />
          </Page>
        </>
      )}

      {/* ════════════════════════════════════════════════════════════════
          05 — BILDSPRACHE
       ════════════════════════════════════════════════════════════════ */}
      {(styleguide.imageryStyle || styleguide.graphicElements) && (
        <>
          <SectionDividerPage
            num="05"
            title="Bildsprache & Fotografie"
            description="Bilder transportieren Emotionen und Stimmungen. Ein konsistenter Bildstil ist essenziell fuer die Markenidentitaet."
          />

          <Page size="A4" style={s.page}>
            <View style={s.pageInner}>
              {styleguide.imageryStyle && (
                <>
                  <Text style={s.label}>Fotostil & Bildwelt</Text>
                  <Text style={s.bodyLarge}>{styleguide.imageryStyle}</Text>
                </>
              )}

              {imageryDosdonts && (
                <View style={s.twoCol}>
                  <View style={s.col}>
                    <View style={s.doCard}>
                      <Text style={s.doCardTitle}>Bildstil — Richtig</Text>
                      {imageryDosdonts.dos?.map((d, i) => (
                        <View key={i} style={s.doItem}>
                          <Text style={s.doIcon}>+</Text>
                          <Text style={s.doText}>{d}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                  <View style={s.col}>
                    <View style={s.dontCard}>
                      <Text style={s.dontCardTitle}>Bildstil — Falsch</Text>
                      {imageryDosdonts.donts?.map((d, i) => (
                        <View key={i} style={s.doItem}>
                          <Text style={s.dontIcon}>-</Text>
                          <Text style={s.doText}>{d}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                </View>
              )}

              {styleguide.graphicElements && (
                <>
                  <View style={s.divider} />
                  <Text style={s.heading2}>Grafische Elemente & Icons</Text>
                  <Text style={s.bodyText}>{styleguide.graphicElements}</Text>
                </>
              )}
            </View>
            <Footer clientName={clientName} />
          </Page>
        </>
      )}

      {/* ════════════════════════════════════════════════════════════════
          06 — TONE OF VOICE
       ════════════════════════════════════════════════════════════════ */}
      <SectionDividerPage
        num="06"
        title="Tone of Voice"
        description="Die Stimme der Marke definiert, wie sie kommuniziert. Von der Ansprache bis zur Wortwahl — Konsistenz schafft Vertrauen."
      />

      <Page size="A4" style={s.page}>
        <View style={s.pageInner}>
          <Text style={s.bodyLarge}>{styleguide.toneOfVoice}</Text>

          {/* Voice Dimensions */}
          {voiceDimensions && (
            <>
              <Text style={s.heading2}>Brand Voice Dimensionen</Text>
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
                {Object.entries(voiceDimensions).map(([key, val]) => {
                  const labels: Record<string, string> = { character: "Charakter", tone: "Ton", language: "Sprache", purpose: "Zweck" };
                  return (
                    <View key={key} style={{ ...s.card, flex: 1, minWidth: 100 }}>
                      <Text style={s.cardTitle}>{labels[key] || key}</Text>
                      <Text style={s.cardText}>{val}</Text>
                    </View>
                  );
                })}
              </View>
            </>
          )}

          {/* Address Form & Gender */}
          {(styleguide.addressForm || styleguide.genderLanguage) && (
            <View style={s.row}>
              {styleguide.addressForm && <Text style={s.badgeAccent}>Ansprache: {styleguide.addressForm}</Text>}
              {styleguide.genderLanguage && <Text style={s.badge}>{styleguide.genderLanguage}</Text>}
            </View>
          )}

          {/* Corporate Wording */}
          {corporateWording && (
            <>
              <Text style={s.heading2}>Corporate Wording</Text>
              <View style={s.twoCol}>
                <View style={s.col}>
                  <View style={s.doCard}>
                    <Text style={s.doCardTitle}>Bevorzugte Begriffe</Text>
                    {corporateWording.preferred?.map((w, i) => (
                      <View key={i} style={s.doItem}>
                        <Text style={s.doIcon}>+</Text>
                        <Text style={s.doText}>{w}</Text>
                      </View>
                    ))}
                  </View>
                </View>
                <View style={s.col}>
                  <View style={s.dontCard}>
                    <Text style={s.dontCardTitle}>Vermiedene Begriffe</Text>
                    {corporateWording.avoided?.map((w, i) => (
                      <View key={i} style={s.doItem}>
                        <Text style={s.dontIcon}>-</Text>
                        <Text style={s.doText}>{w}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              </View>
            </>
          )}
        </View>
        <Footer clientName={clientName} />
      </Page>

      {/* Tone Examples Page */}
      {toneExamples && (
        <Page size="A4" style={s.page}>
          <View style={s.pageInner}>
            <Text style={s.heading}>Tone of Voice — Beispiele</Text>

            <Text style={s.heading2}>So klingt die Marke</Text>
            {toneExamples.dos?.map((ex, i) => (
              <View key={i} style={s.doCard}>
                <Text style={s.doCardTitle}>{ex.context}</Text>
                <Text style={{ fontSize: 11, color: C.darkGray, fontFamily: "Helvetica-Oblique", marginBottom: 4 }}>{ex.good}</Text>
                {ex.explanation && <Text style={{ fontSize: 9, color: C.medGray }}>{ex.explanation}</Text>}
              </View>
            ))}

            <View style={s.divider} />

            <Text style={s.heading2}>So klingt die Marke nicht</Text>
            {toneExamples.donts?.map((ex, i) => (
              <View key={i} style={s.dontCard}>
                <Text style={s.dontCardTitle}>{ex.context}</Text>
                <Text style={{ fontSize: 11, color: C.darkGray, fontFamily: "Helvetica-Oblique", marginBottom: 4 }}>{ex.bad}</Text>
                {ex.explanation && <Text style={{ fontSize: 9, color: C.medGray }}>{ex.explanation}</Text>}
              </View>
            ))}
          </View>
          <Footer clientName={clientName} />
        </Page>
      )}

      {/* ════════════════════════════════════════════════════════════════
          07 — MARKENRICHTLINIEN (Do's & Don'ts)
       ════════════════════════════════════════════════════════════════ */}
      {dosDonts && (
        <Page size="A4" style={s.page}>
          <View style={s.pageInner}>
            <Text style={s.sectionNumber}>07</Text>
            <Text style={s.heading}>Markenrichtlinien</Text>
            <View style={s.twoCol}>
              <View style={s.col}>
                <View style={s.doCard}>
                  <Text style={s.doCardTitle}>Dos</Text>
                  {dosDonts.dos?.map((d, i) => (
                    <View key={i} style={s.doItem}>
                      <Text style={s.doIcon}>+</Text>
                      <Text style={s.doText}>{d}</Text>
                    </View>
                  ))}
                </View>
              </View>
              <View style={s.col}>
                <View style={s.dontCard}>
                  <Text style={s.dontCardTitle}>Don&apos;ts</Text>
                  {dosDonts.donts?.map((d, i) => (
                    <View key={i} style={s.doItem}>
                      <Text style={s.dontIcon}>-</Text>
                      <Text style={s.doText}>{d}</Text>
                    </View>
                  ))}
                </View>
              </View>
            </View>
          </View>
          <Footer clientName={clientName} />
        </Page>
      )}

      {/* ════════════════════════════════════════════════════════════════
          08 — SOCIAL MEDIA
       ════════════════════════════════════════════════════════════════ */}
      {socialMedia && (
        <>
          <SectionDividerPage
            num="08"
            title="Social Media Guidelines"
            description="Plattformspezifische Richtlinien fuer eine konsistente und wirkungsvolle Markenpraesenz in sozialen Medien."
          />

          <Page size="A4" style={s.page}>
            <View style={s.pageInner}>
              {Object.entries(socialMedia).map(([platform, data]) => (
                <View key={platform} style={s.socialCard}>
                  <Text style={s.socialTitle}>{platform.charAt(0).toUpperCase() + platform.slice(1)}</Text>
                  <Text style={s.socialMeta}>{data.style}</Text>
                  <Text style={s.socialMeta}>Ton: {data.tone}</Text>
                  {data.frequency && <Text style={s.socialMeta}>Frequenz: {data.frequency}</Text>}
                  {data.hashtags && <Text style={s.socialMeta}>Hashtags: {data.hashtags}</Text>}
                  <View style={s.tagRow}>
                    {data.formats?.map((f, i) => (
                      <Text key={i} style={s.badge}>{f}</Text>
                    ))}
                  </View>
                </View>
              ))}
            </View>
            <Footer clientName={clientName} />
          </Page>
        </>
      )}

      {/* ════════════════════════════════════════════════════════════════
          09 — ANWENDUNGSBEISPIELE
       ════════════════════════════════════════════════════════════════ */}
      {applicationExamples && (
        <Page size="A4" style={s.page}>
          <View style={s.pageInner}>
            <Text style={s.sectionNumber}>09</Text>
            <Text style={s.heading}>Anwendungsbeispiele</Text>

            <View style={s.card}>
              <Text style={s.cardTitle}>Digital</Text>
              <Text style={s.cardText}>{applicationExamples.digital}</Text>
            </View>
            <View style={s.card}>
              <Text style={s.cardTitle}>Print</Text>
              <Text style={s.cardText}>{applicationExamples.print}</Text>
            </View>
            <View style={s.card}>
              <Text style={s.cardTitle}>Werbung</Text>
              <Text style={s.cardText}>{applicationExamples.advertising}</Text>
            </View>
          </View>
          <Footer clientName={clientName} />
        </Page>
      )}

      {/* ════════════════════════════════════════════════════════════════
          BACK COVER
       ════════════════════════════════════════════════════════════════ */}
      <Page size="A4" style={s.coverPage}>
        <View style={s.coverTopBar} />
        <View style={s.coverContent}>
          <Text style={{ ...s.coverTitle, fontSize: 28 }}>{clientName}</Text>
          <Text style={{ ...s.coverSubtitle, fontSize: 14, marginTop: 12 }}>
            Brand Style Guide — Erstellt mit Zovany
          </Text>
          <Text style={{ ...s.coverFooterText, marginTop: 40 }}>
            Dieses Dokument ist vertraulich und nur fuer den internen Gebrauch bestimmt.
            Alle Markenelemente sind Eigentum von {clientName}.
          </Text>
        </View>
        <View style={s.coverFooter}>
          <Text style={s.coverFooterText}>{today}</Text>
          <Text style={s.coverFooterText}>zovany.ai</Text>
        </View>
      </Page>
    </Document>
  );
}
