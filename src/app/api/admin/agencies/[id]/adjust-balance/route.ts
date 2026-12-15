import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdmin, createAdminAuditLog } from "@/lib/admin-auth";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error, session } = await requirePlatformAdmin();
  if (error) return error;

  const { id } = await params;
  const body = await req.json();
  const { amountCents, reason } = body;

  if (typeof amountCents !== "number" || amountCents === 0) {
    return NextResponse.json(
      { error: "amountCents muss eine Zahl ungleich 0 sein" },
      { status: 400 }
    );
  }

  if (!reason || typeof reason !== "string") {
    return NextResponse.json(
      { error: "reason ist erforderlich" },
      { status: 400 }
    );
  }

  const agency = await prisma.agency.findUnique({ where: { id } });
  if (!agency) {
    return NextResponse.json({ error: "Agentur nicht gefunden" }, { status: 404 });
  }

  const isTopUp = amountCents > 0;
  const type = isTopUp ? "TOPUP" : "DEBIT";

  const [updatedAgency] = await prisma.$transaction([
    prisma.agency.update({
      where: { id },
      data: { balanceCents: { increment: amountCents } },
      select: { balanceCents: true },
    }),
    prisma.balanceTransaction.create({
      data: {
        agencyId: id,
        type,
        amountCents,
        balanceAfter: 0, // Will be updated below
        description: `Admin: ${reason}`,
      },
    }),
  ]);

  // Update balanceAfter on the transaction
  const lastTx = await prisma.balanceTransaction.findFirst({
    where: { agencyId: id, type, description: `Admin: ${reason}` },
    orderBy: { createdAt: "desc" },
  });
  if (lastTx) {
    await prisma.balanceTransaction.update({
      where: { id: lastTx.id },
      data: { balanceAfter: updatedAgency.balanceCents },
    });
  }

  const adminId = (session!.user as { id: string }).id;
  await createAdminAuditLog(prisma, adminId, "BALANCE_ADJUST", "AGENCY", id, {
    amountCents,
    reason,
    newBalance: updatedAgency.balanceCents,
  });

  return NextResponse.json({
    balanceCents: updatedAgency.balanceCents,
    amountCents,
    type,
  });
}
