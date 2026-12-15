import { NextResponse } from "next/server";
import { getPortalSession, verifyPortalToken } from "@/lib/portal-auth";
import { prisma } from "@/lib/prisma";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;

  const session = await getPortalSession(req);
  if (!session || session.token !== token) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const portalAccess = await verifyPortalToken(token);
  if (!portalAccess) {
    return NextResponse.json({ error: "Ungueltiger Portal-Zugang" }, { status: 404 });
  }

  const creatives = await prisma.generatedCreative.findMany({
    where: {
      OR: [
        { clientId: portalAccess.clientId },
        { batch: { clientId: portalAccess.clientId } },
      ],
      // Only show creatives that are ready for client review
      approvalStatus: { in: ["pending_client", "approved", "changes_requested"] },
    },
    include: {
      batch: {
        select: {
          strategy: { select: { title: true } },
        },
      },
      comments: {
        orderBy: { createdAt: "desc" },
        take: 20,
        select: {
          id: true,
          content: true,
          authorType: true,
          authorName: true,
          createdAt: true,
        },
      },
    },
    orderBy: { scheduledDate: "asc" },
  });

  // Add stats
  const stats = {
    total: creatives.length,
    pendingApproval: creatives.filter((c) => c.approvalStatus === "pending_client").length,
    approved: creatives.filter((c) => c.approvalStatus === "approved").length,
    changesRequested: creatives.filter((c) => c.approvalStatus === "changes_requested").length,
  };

  return NextResponse.json({ creatives, stats });
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;

  const session = await getPortalSession(req);
  if (!session || session.token !== token) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const portalAccess = await verifyPortalToken(token);
  if (!portalAccess) {
    return NextResponse.json({ error: "Ungueltiger Portal-Zugang" }, { status: 404 });
  }

  try {
    const { creativeId, action, comment } = await req.json();

    if (!creativeId || !["approve", "request_changes", "reject"].includes(action)) {
      return NextResponse.json({ error: "Ungueltige Anfrage" }, { status: 400 });
    }

    // Verify the creative belongs to this client
    const creative = await prisma.generatedCreative.findFirst({
      where: {
        id: creativeId,
        OR: [
          { clientId: portalAccess.clientId },
          { batch: { clientId: portalAccess.clientId } },
        ],
      },
    });

    if (!creative) {
      return NextResponse.json({ error: "Creative nicht gefunden" }, { status: 404 });
    }

    // Map action to status updates
    const statusMap: Record<string, { status: string; approvalStatus: string; lifecycleStatus: string }> = {
      approve: { status: "APPROVED", approvalStatus: "approved", lifecycleStatus: "approved" },
      request_changes: { status: "GENERATED", approvalStatus: "changes_requested", lifecycleStatus: "iteration_suggested" },
      reject: { status: "REJECTED", approvalStatus: "changes_requested", lifecycleStatus: "iteration_suggested" },
    };

    const updates = statusMap[action];

    const updated = await prisma.generatedCreative.update({
      where: { id: creativeId },
      data: {
        status: updates.status,
        approvalStatus: updates.approvalStatus,
        lifecycleStatus: updates.lifecycleStatus,
        approvedAt: action === "approve" ? new Date() : undefined,
        approvedBy: action === "approve" ? (session.email || "client") : undefined,
      },
    });

    // Add comment if provided
    if (comment && comment.trim()) {
      await prisma.creativeComment.create({
        data: {
          creativeId,
          content: comment.trim(),
          authorType: "client",
          authorName: session.email || "Kunde",
        },
      });
    }

    // Auto-add system comment for action
    const actionLabels: Record<string, string> = {
      approve: "Creative freigegeben",
      request_changes: "Aenderungen angefordert",
      reject: "Creative abgelehnt",
    };

    await prisma.creativeComment.create({
      data: {
        creativeId,
        content: actionLabels[action],
        authorType: "system",
        authorName: "System",
      },
    });

    // ── Feed qualitative feedback into Client Brain ──
    const feedbackClientId = creative.clientId || (creative as Record<string, unknown>).batch
      ? await prisma.generatedCreative.findUnique({
          where: { id: creativeId },
          select: { batch: { select: { clientId: true } } },
        }).then((c) => c?.batch?.clientId)
      : null;
    const resolvedClientId = creative.clientId || feedbackClientId;

    if (resolvedClientId) {
      try {
        const { enrichClientBrain } = await import("@/services/intelligence-layer");
        if (action === "reject" || action === "request_changes") {
          const reason = comment?.trim() || actionLabels[action];
          await enrichClientBrain(resolvedClientId, {
            source: "client_feedback",
            losingPatterns: [`Kundenablehnung: ${reason} (Creative: "${creative.headline?.substring(0, 50) || "ohne Headline"}")`],
          });
        } else if (action === "approve") {
          await enrichClientBrain(resolvedClientId, {
            source: "client_feedback",
            winningPatterns: [`Vom Kunden freigegeben: "${creative.headline?.substring(0, 50) || "ohne Headline"}"`],
          });
        }
      } catch (err) {
        console.error("[PortalFeedback] Brain enrichment failed:", err);
      }
    }

    return NextResponse.json({ creative: updated });
  } catch (error) {
    console.error("Creative update error:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ error: "Fehler beim Aktualisieren" }, { status: 500 });
  }
}

// POST: Add a comment without changing status
export async function POST(
  req: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;

  const session = await getPortalSession(req);
  if (!session || session.token !== token) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const portalAccess = await verifyPortalToken(token);
  if (!portalAccess) {
    return NextResponse.json({ error: "Ungueltiger Portal-Zugang" }, { status: 404 });
  }

  try {
    const { creativeId, content } = await req.json();

    if (!creativeId || !content?.trim()) {
      return NextResponse.json({ error: "Kommentar darf nicht leer sein" }, { status: 400 });
    }

    // Verify creative belongs to client
    const creative = await prisma.generatedCreative.findFirst({
      where: {
        id: creativeId,
        OR: [
          { clientId: portalAccess.clientId },
          { batch: { clientId: portalAccess.clientId } },
        ],
      },
    });

    if (!creative) {
      return NextResponse.json({ error: "Creative nicht gefunden" }, { status: 404 });
    }

    const comment = await prisma.creativeComment.create({
      data: {
        creativeId,
        content: content.trim(),
        authorType: "client",
        authorName: session.email || "Kunde",
      },
    });

    return NextResponse.json({ comment });
  } catch (error) {
    console.error("Comment error:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ error: "Fehler beim Kommentieren" }, { status: 500 });
  }
}
