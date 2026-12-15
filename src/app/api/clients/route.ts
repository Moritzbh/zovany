import { NextResponse, after } from "next/server";
import crypto from "crypto";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { crawlWebsite } from "@/services/crawl-service";
import { runFullAnalysisWorkflow } from "@/services/ai-service";
import { runDocumentCompressionPipeline } from "@/services/document-compression-pipeline";
import { handleAIError } from "@/lib/ai-error-handler";
import { checkBalance, ESTIMATED_COSTS } from "@/lib/balance-guard";
import { generateSubdomain, getPortalSubdomainUrl } from "@/lib/portal-subdomain";
import { sendEmail } from "@/lib/email";
import { portalInvitationEmail } from "@/lib/email-templates/portal-invitation";
import { CLIENT_PORTAL_ENABLED } from "@/config/features";
import { parseAgencyLogo } from "@/lib/utils";
import { logAgencyActivity } from "@/lib/agency-activity";

export const maxDuration = 300; // 5 minutes — Vercel Pro plan limit

export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as { agencyId: string }).agencyId;

  const clients = await prisma.client.findMany({
    where: { agencyId },
    include: {
      styleguide: { select: { id: true, status: true } },
      marketAnalysis: { select: { id: true, status: true } },
      metaConnection: { select: { status: true } },
      _count: {
        select: {
          campaigns: true,
          strategies: true,
          competitors: true,
          creativeBatches: true,
          manualCreatives: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  // Count batch creatives per client
  const clientIds = clients.map((c) => c.id);
  const batchCreativeCounts = await prisma.generatedCreative.groupBy({
    by: ["batchId"],
    where: {
      batch: { clientId: { in: clientIds } },
    },
    _count: true,
  });

  // Get batch→client mapping
  const batchesWithClient = await prisma.creativeBatch.findMany({
    where: { clientId: { in: clientIds } },
    select: { id: true, clientId: true },
  });
  const batchClientMap = new Map(batchesWithClient.map((b) => [b.id, b.clientId]));

  // Sum batch creatives per client
  const batchCreativesByClient = new Map<string, number>();
  for (const entry of batchCreativeCounts) {
    if (entry.batchId) {
      const cId = batchClientMap.get(entry.batchId);
      if (cId) {
        batchCreativesByClient.set(cId, (batchCreativesByClient.get(cId) || 0) + entry._count);
      }
    }
  }

  // Add computed fields (expose booleans, not tokens)
  const clientsEnriched = clients.map((c) => ({
    ...c,
    metaConnected: c.metaConnection?.status === "active" || !!c.metaAdAccountId,
    totalCreatives: (c._count.manualCreatives || 0) + (batchCreativesByClient.get(c.id) || 0),
    metaConnection: undefined, // strip from response
    metaAccessToken: undefined,
  }));

  return NextResponse.json({ clients: clientsEnriched });
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as { agencyId: string }).agencyId;

  try {
    const { name, website, instagramUrl, tiktokUrl, industry, targetAudience, budgetRange, goals, documents, logoUrl, logoRightsConfirmed, portalEmail, geoTargeting, geoTargetingScope } = await req.json();

    if (!name) {
      return NextResponse.json(
        { error: "Name ist erforderlich" },
        { status: 400 }
      );
    }

    // E-Com-Motor (seit 24.09.2026): Kunde anlegen heißt Name plus Verbindungen. Die Manus-Analyse (Credits, Crawl,
    // Hintergrundlauf) läuft nur noch, wenn CLIENT_ANALYSIS_MANUS=true gesetzt ist. Das Markenprofil kommt aus Shop und Anzeigen.
    const manusAnalyse = process.env.CLIENT_ANALYSIS_MANUS === "true";
    if (manusAnalyse) await checkBalance(agencyId, ESTIMATED_COSTS.manus);

    let crawledData = null;
    if (website && manusAnalyse) {
      void logAgencyActivity({ agencyId, type: "CRAWL_START", surface: "client_create", metadata: { website } });
      try {
        crawledData = await crawlWebsite(website);
        void logAgencyActivity({ agencyId, type: "CRAWL_COMPLETE", surface: "client_create", metadata: { website, ok: true } });
      } catch (err) {
        console.error("Crawl error:", err instanceof Error ? err.message : "Unknown error");
        void logAgencyActivity({ agencyId, type: "CRAWL_COMPLETE", surface: "client_create", metadata: { website, ok: false, error: err instanceof Error ? err.message : "unknown" } });
      }
    }

    // Get agency info for subdomain + invitation email branding + plan check
    const agency = await prisma.agency.findUnique({
      where: { id: agencyId },
      select: { name: true, logo: true, primaryColor: true, subscriptionPlan: true },
    });

    const client = await prisma.client.create({
      data: {
        name,
        website,
        instagramUrl: instagramUrl || null,
        tiktokUrl: tiktokUrl || null,
        industry,
        targetAudience: targetAudience || null,
        budgetRange: budgetRange || null,
        goals: goals || null,
        documents: documents ? JSON.stringify(documents) : null,
        logoUrl: logoUrl || null,
        logoRightsConfirmed: logoRightsConfirmed === true,
        logoRightsConfirmedAt: logoRightsConfirmed === true ? new Date() : null,
        geoTargeting: geoTargeting || null,
        geoTargetingScope: geoTargetingScope || null,
        agencyId,
        crawledData: crawledData ? JSON.stringify(crawledData) : null,
        // DEMO plan skips the auto-analysis — workflowStatus stays IDLE so
        // the manual brand form shows in the analysis tab immediately.
        workflowStatus: agency?.subscriptionPlan === "DEMO" || !manusAnalyse ? "IDLE" : "ANALYZING",
      },
    });

    void logAgencyActivity({
      agencyId,
      clientId: client.id,
      type: "CLIENT_CREATE",
      surface: "clients",
      metadata: { name, website: website || null, industry: industry || null },
    });

    // Auto-create portal access with white-label subdomain (only while the portal is switched on)
    let portalUrl: string | null = null;
    let subdomain: string | null = null;
    if (CLIENT_PORTAL_ENABLED) {
      try {
        subdomain = await generateSubdomain(name, agency?.name || "portal");
        const portalAccess = await prisma.clientPortalAccess.create({
          data: { clientId: client.id, subdomain, token: crypto.randomBytes(32).toString("hex") },
        });
        portalUrl = getPortalSubdomainUrl(subdomain);

        // If email provided, create portal user and send invitation
        if (portalEmail && typeof portalEmail === "string") {
          const normalizedEmail = portalEmail.toLowerCase().trim();
          await prisma.portalUser.create({
            data: {
              portalAccessId: portalAccess.id,
              email: normalizedEmail,
              status: "invited",
            },
          });

          try {
            const { subject, html } = portalInvitationEmail({
              agencyName: agency?.name || "Deine Agentur",
              agencyLogo: parseAgencyLogo(agency?.logo),
              primaryColor: agency?.primaryColor || undefined,
              portalUrl,
              clientName: name,
            });
            await sendEmail({ to: normalizedEmail, subject, html, fromName: agency?.name || undefined });
          } catch (emailErr) {
            console.error("[portal-invitation-email] Non-critical error:", emailErr instanceof Error ? emailErr.message : "Unknown");
          }
        }
      } catch (portalErr) {
        console.error("[portal-auto-create] Non-critical error:", portalErr instanceof Error ? portalErr.message : "Unknown");
      }
    }

    // DEMO plan skips the analysis workflow entirely — Phase 1 is replaced by
    // the manual brand form on the client detail page.
    if (manusAnalyse && agency?.subscriptionPlan !== "DEMO") {
      // Run full analysis workflow in the background (survives after response)
      after(async () => {
        try {
          // Step 1: Compress documents (if any) before analysis
          try {
            await runDocumentCompressionPipeline(client.id, agencyId);
          } catch (docErr) {
            console.error("[document-compression] Non-critical error:", docErr instanceof Error ? docErr.message : "Unknown");
          }
          // Step 2: Run full analysis workflow
          await runFullAnalysisWorkflow(client.id);
        } catch (err) {
          console.error("Background workflow error:", err instanceof Error ? err.message : "Unknown error");
          await prisma.client.update({
            where: { id: client.id },
            data: { workflowStatus: "FAILED" },
          }).catch(() => {});
        }
      });
    }

    return NextResponse.json({ client, crawledData, portalUrl, subdomain });
  } catch (error) {
    return handleAIError(error, "Kunden-Erstellung");
  }
}
