import { brandZugriff } from "@/lib/brand-zugriff";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { renderToBuffer } from "@react-pdf/renderer";
import React from "react";
import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";

export const maxDuration = 30;

const s = StyleSheet.create({
  page: { padding: 50, fontFamily: "Helvetica", fontSize: 10, color: "#1a1a1a" },
  cover: { flex: 1, justifyContent: "center", alignItems: "center" },
  coverTitle: { fontSize: 32, fontFamily: "Helvetica-Bold", marginBottom: 8 },
  coverSub: { fontSize: 14, color: "#666" },
  coverLabel: { fontSize: 11, color: "#999", marginTop: 40 },
  title: { fontSize: 18, fontFamily: "Helvetica-Bold", marginBottom: 12, marginTop: 20 },
  subtitle: { fontSize: 13, fontFamily: "Helvetica-Bold", marginBottom: 6, marginTop: 12 },
  text: { fontSize: 10, lineHeight: 1.6, color: "#333", marginBottom: 6 },
  card: { backgroundColor: "#f8f8f8", borderRadius: 8, padding: 12, marginBottom: 8 },
  cardTitle: { fontSize: 10, fontFamily: "Helvetica-Bold", marginBottom: 4 },
  cardText: { fontSize: 9, color: "#555", lineHeight: 1.5 },
  badge: { fontSize: 7, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: "#e5e7eb" },
  badgeHigh: { backgroundColor: "#fee2e2", color: "#dc2626" },
  badgeMedium: { backgroundColor: "#fef3c7", color: "#d97706" },
  badgeLow: { backgroundColor: "#dcfce7", color: "#16a34a" },
  row: { flexDirection: "row", gap: 8, marginBottom: 4 },
  footer: { position: "absolute", bottom: 30, left: 50, right: 50, textAlign: "center" as const, fontSize: 8, color: "#999" },
  divider: { height: 1, backgroundColor: "#e5e7eb", marginVertical: 12 },
});

function safeParse<T>(str: string | null): T | null {
  if (!str) return null;
  try { return JSON.parse(str); } catch { return null; }
}

function MarketAnalysisPDF({ clientName, marketAnalysis, competitors }: {
  clientName: string;
  marketAnalysis: { marketOverview: string; trends: string; opportunities: string; threats: string; targetSegments: string | null; recommendations: string | null };
  competitors: { name: string; website: string; analysis: string; swotAnalysis: string | null; marketPosition: string | null }[];
}) {
  const trends = safeParse<{ title: string; description: string; relevance: string }[]>(marketAnalysis.trends) || [];
  const opportunities = safeParse<{ title: string; description: string; priority: string }[]>(marketAnalysis.opportunities) || [];
  const threats = safeParse<{ title: string; description: string; severity: string }[]>(marketAnalysis.threats) || [];
  const recommendations = safeParse<{ title: string; description: string }[]>(marketAnalysis.recommendations);

  return (
    <Document>
      <Page size="A4" style={s.page}>
        <View style={s.cover}>
          <Text style={s.coverTitle}>{clientName}</Text>
          <Text style={s.coverSub}>Markt- & Wettbewerbsanalyse</Text>
          <Text style={s.coverLabel}>Erstellt mit Zovany</Text>
        </View>
      </Page>

      <Page size="A4" style={s.page}>
        <Text style={s.title}>Marktuebersicht</Text>
        <Text style={s.text}>{marketAnalysis.marketOverview}</Text>

        <View style={s.divider} />

        <Text style={s.title}>Wettbewerber</Text>
        {competitors.map((comp, i) => {
          const analysis = safeParse<{ summary: string; strengths: string[]; weaknesses: string[] }>(comp.analysis);
          return (
            <View key={i} style={s.card}>
              <Text style={s.cardTitle}>{comp.name}</Text>
              <Text style={s.cardText}>{comp.website}</Text>
              {analysis?.summary && <Text style={{ ...s.cardText, marginTop: 4 }}>{analysis.summary}</Text>}
              {comp.marketPosition && <Text style={{ ...s.cardText, marginTop: 4 }}>Position: {comp.marketPosition}</Text>}
            </View>
          );
        })}

        <Text style={s.footer}>{clientName} - Marktanalyse</Text>
      </Page>

      <Page size="A4" style={s.page}>
        <Text style={s.title}>Markttrends</Text>
        {trends.map((t, i) => (
          <View key={i} style={s.card}>
            <View style={s.row}>
              <Text style={s.cardTitle}>{t.title}</Text>
              <Text style={[s.badge, t.relevance === "high" ? s.badgeHigh : t.relevance === "medium" ? s.badgeMedium : s.badgeLow]}>{t.relevance}</Text>
            </View>
            <Text style={s.cardText}>{t.description}</Text>
          </View>
        ))}

        <View style={s.divider} />

        <Text style={s.title}>Chancen</Text>
        {opportunities.map((o, i) => (
          <View key={i} style={s.card}>
            <Text style={s.cardTitle}>{o.title}</Text>
            <Text style={s.cardText}>{o.description}</Text>
          </View>
        ))}

        <Text style={s.footer}>{clientName} - Marktanalyse</Text>
      </Page>

      <Page size="A4" style={s.page}>
        <Text style={s.title}>Risiken</Text>
        {threats.map((t, i) => (
          <View key={i} style={s.card}>
            <View style={s.row}>
              <Text style={s.cardTitle}>{t.title}</Text>
              <Text style={[s.badge, t.severity === "high" ? s.badgeHigh : t.severity === "medium" ? s.badgeMedium : s.badgeLow]}>{t.severity}</Text>
            </View>
            <Text style={s.cardText}>{t.description}</Text>
          </View>
        ))}

        {recommendations && recommendations.length > 0 && (
          <>
            <View style={s.divider} />
            <Text style={s.title}>Empfehlungen</Text>
            {recommendations.map((r, i) => (
              <View key={i} style={s.card}>
                <Text style={s.cardTitle}>{r.title}</Text>
                <Text style={s.cardText}>{r.description}</Text>
              </View>
            ))}
          </>
        )}

        <Text style={s.footer}>{clientName} - Marktanalyse</Text>
      </Page>
    </Document>
  );
}

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const clientId = searchParams.get("clientId");

  if (!clientId) {
    return NextResponse.json({ error: "clientId erforderlich" }, { status: 400 });
  }
  const access = await brandZugriff(clientId);
  if (access.error) return access.error;


  const client = await prisma.client.findUnique({
    where: { id: clientId },
    include: { marketAnalysis: true, competitors: true },
  });

  if (!client || !client.marketAnalysis) {
    return NextResponse.json({ error: "Keine Marktanalyse gefunden" }, { status: 404 });
  }

  try {
    const element = React.createElement(MarketAnalysisPDF, {
        clientName: client.name,
        marketAnalysis: client.marketAnalysis,
        competitors: client.competitors,
      });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const buffer = await renderToBuffer(element as any);

    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${client.name.replace(/[^a-zA-Z0-9]/g, "_")}_Marktanalyse.pdf"`,
      },
    });
  } catch (error) {
    console.error("PDF generation error:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ error: "PDF konnte nicht erstellt werden" }, { status: 500 });
  }
}
