import { NextResponse } from "next/server";
import { getPortalSession } from "@/lib/portal-auth";
import { prisma } from "@/lib/prisma";
import { renderToBuffer } from "@react-pdf/renderer";
import React from "react";
import { StyleguidePDF } from "@/services/pdf/styleguide-pdf";
import { StrategyPDF } from "@/services/pdf/strategy-pdf";

export const maxDuration = 30;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const render = renderToBuffer as (element: any) => Promise<Buffer>;

/**
 * GET /api/portal/[token]/pdf?type=analyse|strategie
 * Generate and download a PDF for the customer portal.
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;

  // Verify portal session
  const session = await getPortalSession(req);
  if (!session || session.token !== token) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const url = new URL(req.url);
  const type = url.searchParams.get("type");

  if (!type || !["analyse", "strategie"].includes(type)) {
    return NextResponse.json(
      { error: "type Parameter erforderlich (analyse oder strategie)" },
      { status: 400 }
    );
  }

  try {
    const client = await prisma.client.findUniqueOrThrow({
      where: { id: session.clientId },
      include: {
        styleguide: true,
        strategies: { orderBy: { createdAt: "desc" }, take: 1 },
      },
    });

    let pdfBuffer: Buffer;
    let filename: string;

    if (type === "analyse") {
      if (!client.styleguide) {
        return NextResponse.json(
          { error: "Kein Styleguide vorhanden" },
          { status: 404 }
        );
      }

      pdfBuffer = await render(
        React.createElement(StyleguidePDF, {
          clientName: client.name,
          styleguide: client.styleguide,
        })
      );
      filename = `${client.name.replace(/\s+/g, "_")}_Analyse_Styleguide.pdf`;
    } else {
      // strategie
      const strategy = client.strategies[0];
      if (!strategy) {
        return NextResponse.json(
          { error: "Keine Strategie vorhanden" },
          { status: 404 }
        );
      }

      pdfBuffer = await render(
        React.createElement(StrategyPDF, {
          clientName: client.name,
          strategy: {
            title: strategy.title,
            description: strategy.description || "",
            goal: strategy.goal || "",
            targetAudience: strategy.targetAudience || "",
            budget: strategy.exactBudget ?? strategy.budget,
            frequencyDays: strategy.frequencyDays,
            aiRecommendation: strategy.aiRecommendation || "",
            kpis: strategy.kpis as string | null,
            budgetAllocation: strategy.budgetAllocation as string | null,
            channelStrategy: strategy.channelStrategy as string | null,
            creativeStrategy: strategy.creativeStrategy as string | null,
          },
        })
      );
      filename = `${client.name.replace(/\s+/g, "_")}_Strategie.pdf`;
    }

    return new Response(new Uint8Array(pdfBuffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    console.error("PDF generation error:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json(
      { error: "Fehler beim Generieren des PDFs" },
      { status: 500 }
    );
  }
}
