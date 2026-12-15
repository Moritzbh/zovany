import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { handleAIError } from "@/lib/ai-error-handler";
import type { ExtendedSession } from "@/types";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ batchId: string }> }
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session as ExtendedSession).user.agencyId;

  try {
    const { batchId } = await params;

    const batch = await prisma.creativeBatch.findFirst({
      where: { id: batchId, client: { agencyId } },
      include: {
        creatives: {
          orderBy: { scheduledDate: "asc" },
        },
      },
    });

    if (!batch) {
      return NextResponse.json(
        { error: "Batch nicht gefunden" },
        { status: 404 }
      );
    }

    return NextResponse.json({ batch });
  } catch (error) {
    return handleAIError(error, "Batch-Abfrage");
  }
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ batchId: string }> }
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session as ExtendedSession).user.agencyId;

  try {
    const { batchId } = await params;

    // Verify batch belongs to user's agency
    const batch = await prisma.creativeBatch.findFirst({
      where: { id: batchId, client: { agencyId } },
      select: { id: true },
    });

    if (!batch) {
      return NextResponse.json(
        { error: "Nicht gefunden" },
        { status: 404 }
      );
    }

    const body = await req.json();
    const { creativeId, action, editedFields } = body as {
      creativeId: string;
      action: "approve" | "reject" | "edit";
      editedFields?: {
        headline?: string;
        primaryText?: string;
        callToAction?: string;
      };
    };

    if (!creativeId || !action) {
      return NextResponse.json(
        { error: "creativeId und action sind erforderlich" },
        { status: 400 }
      );
    }

    let updatedCreative;

    if (action === "approve") {
      updatedCreative = await prisma.generatedCreative.update({
        where: { id: creativeId },
        data: { status: "APPROVED" },
      });
    } else if (action === "reject") {
      updatedCreative = await prisma.generatedCreative.update({
        where: { id: creativeId },
        data: { status: "REJECTED" },
      });
    } else if (action === "edit") {
      if (!editedFields) {
        return NextResponse.json(
          { error: "editedFields sind erforderlich bei action 'edit'" },
          { status: 400 }
        );
      }

      updatedCreative = await prisma.generatedCreative.update({
        where: { id: creativeId },
        data: {
          ...(editedFields.headline !== undefined && {
            headline: editedFields.headline,
          }),
          ...(editedFields.primaryText !== undefined && {
            primaryText: editedFields.primaryText,
          }),
          ...(editedFields.callToAction !== undefined && {
            callToAction: editedFields.callToAction,
          }),
        },
      });
    } else {
      return NextResponse.json(
        { error: "Ungueltige action. Erlaubt: approve, reject, edit" },
        { status: 400 }
      );
    }

    return NextResponse.json({ creative: updatedCreative });
  } catch (error) {
    return handleAIError(error, "Creative-Aktualisierung");
  }
}
