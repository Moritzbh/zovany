import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error: authError } = await requirePlatformAdmin();
  if (authError) return authError;

  const { id } = await params;
  const body = await req.json();
  const { status, adminNotes } = body;

  const data: Record<string, string> = {};
  if (status) data.status = status;
  if (adminNotes !== undefined) data.adminNotes = adminNotes;

  const feedback = await prisma.userFeedback.update({
    where: { id },
    data,
    include: {
      user: { select: { name: true, email: true } },
      agency: { select: { name: true } },
    },
  });

  return NextResponse.json(feedback);
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error: authError } = await requirePlatformAdmin();
  if (authError) return authError;

  const { id } = await params;

  await prisma.userFeedback.delete({ where: { id } });

  return NextResponse.json({ success: true });
}
