/* eslint-disable @typescript-eslint/no-explicit-any */
import React from "react";
import {
  Document,
  Page,
  Text,
  View,
  StyleSheet,
} from "@react-pdf/renderer";

// Cast to allow conditional children (react-pdf types are strict)
const Doc = Document as any;
const Pg = Page as any;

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
  accent: "#6366F1",
  accentLight: "#EEF2FF",
};

const s = StyleSheet.create({
  page: { fontFamily: "Helvetica", fontSize: 10, color: C.darkGray, backgroundColor: C.white },
  pageInner: { paddingHorizontal: 50, paddingTop: 50, paddingBottom: 70 },

  // Cover
  coverPage: { fontFamily: "Helvetica", backgroundColor: C.accent, color: C.white, justifyContent: "space-between", padding: 0 },
  coverContent: { flex: 1, justifyContent: "center", paddingHorizontal: 60 },
  coverLabel: { fontSize: 11, letterSpacing: 4, color: "rgba(255,255,255,0.6)", marginBottom: 20, textTransform: "uppercase" as const },
  coverTitle: { fontSize: 40, fontFamily: "Helvetica-Bold", lineHeight: 1.1, marginBottom: 12 },
  coverSubtitle: { fontSize: 14, color: "rgba(255,255,255,0.8)", lineHeight: 1.5, maxWidth: 380 },
  coverFooter: { paddingHorizontal: 60, paddingBottom: 40 },
  coverFooterText: { fontSize: 9, color: "rgba(255,255,255,0.5)" },

  // Section
  sectionTitle: { fontSize: 22, fontFamily: "Helvetica-Bold", color: C.darkGray, marginBottom: 16 },
  sectionSubtitle: { fontSize: 12, fontFamily: "Helvetica-Bold", color: C.accent, marginBottom: 8, textTransform: "uppercase" as const, letterSpacing: 1 },

  // Content
  paragraph: { fontSize: 11, lineHeight: 1.7, color: C.gray, marginBottom: 12 },
  label: { fontSize: 9, color: C.medGray, letterSpacing: 1, textTransform: "uppercase" as const, marginBottom: 4 },
  value: { fontSize: 12, fontFamily: "Helvetica-Bold", color: C.darkGray, marginBottom: 12 },

  // Card
  card: { backgroundColor: C.bgCard, borderRadius: 8, padding: 16, marginBottom: 12 },
  cardTitle: { fontSize: 11, fontFamily: "Helvetica-Bold", color: C.darkGray, marginBottom: 6 },
  cardText: { fontSize: 10, lineHeight: 1.6, color: C.gray },

  // Grid
  row: { flexDirection: "row", gap: 12, marginBottom: 12 },
  col2: { flex: 1 },

  // KPI badge
  kpiBadge: { backgroundColor: C.accentLight, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 5, marginRight: 6, marginBottom: 6 },
  kpiBadgeText: { fontSize: 9, color: C.accent, fontFamily: "Helvetica-Bold" },

  // Divider
  divider: { height: 1, backgroundColor: C.border, marginVertical: 20 },

  // Highlight box
  highlight: { backgroundColor: C.accentLight, borderRadius: 8, padding: 16, marginBottom: 16 },
  highlightTitle: { fontSize: 10, fontFamily: "Helvetica-Bold", color: C.accent, marginBottom: 6 },
  highlightText: { fontSize: 10, lineHeight: 1.6, color: C.gray },

  // Footer
  footer: { position: "absolute", bottom: 30, left: 50, right: 50, flexDirection: "row", justifyContent: "space-between" },
  footerText: { fontSize: 8, color: C.lightGray },
});

export interface StrategyPDFProps {
  clientName: string;
  strategy: {
    title: string;
    description: string;
    goal: string;
    targetAudience: string;
    budget: number;
    frequencyDays: number;
    aiRecommendation: string;
    kpis: string | null;
    budgetAllocation: string | null;
    channelStrategy: string | null;
    creativeStrategy: string | null;
  };
}

function parseJsonSafe(val: string | null): unknown {
  if (!val) return null;
  try {
    return JSON.parse(val);
  } catch {
    return val;
  }
}

export function StrategyPDF({ clientName, strategy }: StrategyPDFProps) {
  const kpis = parseJsonSafe(strategy.kpis);
  const budgetAllocation = parseJsonSafe(strategy.budgetAllocation);
  const channelStrategy = parseJsonSafe(strategy.channelStrategy);
  const creativeStrategy = parseJsonSafe(strategy.creativeStrategy);
  const today = new Date().toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });

  return (
    <Doc>
      {/* Cover Page */}
      <Pg size="A4" style={s.coverPage}>
        <View style={s.coverContent}>
          <Text style={s.coverLabel}>Social Media Strategie</Text>
          <Text style={s.coverTitle}>{strategy.title}</Text>
          <Text style={s.coverSubtitle}>{clientName}</Text>
        </View>
        <View style={s.coverFooter}>
          <Text style={s.coverFooterText}>Erstellt am {today} | Vertraulich</Text>
        </View>
      </Pg>

      {/* Strategy Overview */}
      <Pg size="A4" style={[s.page, s.pageInner]}>
        <Text style={s.sectionSubtitle}>Überblick</Text>
        <Text style={s.sectionTitle}>Strategie-Zusammenfassung</Text>

        <Text style={s.paragraph}>{strategy.description}</Text>

        <View style={s.divider} />

        <View style={s.row}>
          <View style={s.col2}>
            <Text style={s.label}>Ziel</Text>
            <Text style={s.value}>{strategy.goal || "Nicht definiert"}</Text>
          </View>
          <View style={s.col2}>
            <Text style={s.label}>Budget</Text>
            <Text style={s.value}>
              {strategy.budget.toLocaleString("de-DE")}€ / Monat
            </Text>
          </View>
        </View>

        <View style={s.row}>
          <View style={s.col2}>
            <Text style={s.label}>Zielgruppe</Text>
            <Text style={s.value}>{strategy.targetAudience}</Text>
          </View>
          <View style={s.col2}>
            <Text style={s.label}>Creative-Frequenz</Text>
            <Text style={s.value}>Alle {strategy.frequencyDays} Tage</Text>
          </View>
        </View>

        {/* AI Recommendation */}
        {strategy.aiRecommendation && (
          <View style={s.highlight}>
            <Text style={s.highlightTitle}>KI-Empfehlung</Text>
            <Text style={s.highlightText}>{strategy.aiRecommendation}</Text>
          </View>
        )}

        {/* KPIs */}
        {kpis && Array.isArray(kpis) && kpis.length > 0 && (
          <View>
            <Text style={s.label}>KPIs</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 16 }}>
              {(kpis as Array<string | Record<string, string>>).map((kpi, i) => (
                <View key={i} style={s.kpiBadge}>
                  <Text style={s.kpiBadgeText}>
                    {typeof kpi === "string" ? kpi : kpi?.name || kpi?.metric || JSON.stringify(kpi)}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        )}

        <View style={s.footer}>
          <Text style={s.footerText}>{clientName} — Strategie</Text>
          <Text style={s.footerText}>Seite 1</Text>
        </View>
      </Pg>

      {/* Channel & Creative Strategy */}
      {(channelStrategy || creativeStrategy || budgetAllocation) && (
        <Pg size="A4" style={[s.page, s.pageInner]}>
          <Text style={s.sectionSubtitle}>Details</Text>
          <Text style={s.sectionTitle}>Kanal- &amp; Creative-Strategie</Text>

          {channelStrategy && typeof channelStrategy === "object" && !Array.isArray(channelStrategy) && (
            <View>
              <Text style={[s.label, { marginBottom: 8 }]}>Kanalstrategie</Text>
              {Object.entries(channelStrategy as Record<string, string>).map(
                ([channel, details]) => (
                  <View key={channel} style={s.card}>
                    <Text style={s.cardTitle}>{channel}</Text>
                    <Text style={s.cardText}>
                      {typeof details === "string" ? details : JSON.stringify(details)}
                    </Text>
                  </View>
                )
              )}
            </View>
          )}
          {channelStrategy && typeof channelStrategy === "string" && (
            <View>
              <Text style={[s.label, { marginBottom: 8 }]}>Kanalstrategie</Text>
              <Text style={s.paragraph}>{channelStrategy}</Text>
            </View>
          )}

          {creativeStrategy && (
            <View>
              <View style={s.divider} />
              <Text style={[s.label, { marginBottom: 8 }]}>Creative-Strategie</Text>
              <Text style={s.paragraph}>
                {typeof creativeStrategy === "string"
                  ? creativeStrategy
                  : JSON.stringify(creativeStrategy)}
              </Text>
            </View>
          )}

          {budgetAllocation && (
            <View>
              <View style={s.divider} />
              <Text style={[s.label, { marginBottom: 8 }]}>Budget-Allokation</Text>
              <Text style={s.paragraph}>
                {typeof budgetAllocation === "string"
                  ? budgetAllocation
                  : JSON.stringify(budgetAllocation)}
              </Text>
            </View>
          )}

          <View style={s.footer}>
            <Text style={s.footerText}>{clientName} — Strategie</Text>
            <Text style={s.footerText}>Seite 2</Text>
          </View>
        </Pg>
      )}
    </Doc>
  );
}
