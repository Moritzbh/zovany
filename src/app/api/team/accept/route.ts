import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";

// GET /api/team/accept?token=xxx — validate invite token
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const token = searchParams.get("token");

  if (!token) {
    return NextResponse.json({ error: "Token fehlt" }, { status: 400 });
  }

  const invite = await prisma.teamInvite.findUnique({
    where: { token },
    include: { agency: { select: { name: true } } },
  });

  if (!invite || invite.status !== "pending") {
    return NextResponse.json({ error: "Diese Einladung ist nicht mehr gültig." }, { status: 404 });
  }

  if (invite.expiresAt < new Date()) {
    return NextResponse.json({ error: "Diese Einladung ist abgelaufen. Bitte fordere eine neue an." }, { status: 410 });
  }

  return NextResponse.json({
    email: invite.email,
    agencyName: invite.agency.name,
  });
}

// POST /api/team/accept — accept invite and create account
export async function POST(req: Request) {
  const { token, name, password } = await req.json();

  if (!token || !password) {
    return NextResponse.json({ error: "Token und Passwort erforderlich" }, { status: 400 });
  }

  if (typeof password !== "string" || password.length < 8) {
    return NextResponse.json({ error: "Passwort muss mindestens 8 Zeichen lang sein" }, { status: 400 });
  }

  const invite = await prisma.teamInvite.findUnique({
    where: { token },
  });

  if (!invite || invite.status !== "pending") {
    return NextResponse.json({ error: "Einladung nicht mehr gültig" }, { status: 404 });
  }

  if (invite.expiresAt < new Date()) {
    return NextResponse.json({ error: "Einladung abgelaufen" }, { status: 410 });
  }

  // Check if user already exists
  const existingUser = await prisma.user.findUnique({
    where: { email: invite.email },
  });

  if (existingUser) {
    // If user exists but was soft-deleted, reactivate
    if (existingUser.deletedAt && existingUser.agencyId === invite.agencyId) {
      const hashedPassword = await bcrypt.hash(password, 12);
      await prisma.$transaction([
        prisma.user.update({
          where: { id: existingUser.id },
          data: { deletedAt: null, deleteReason: null, hashedPassword, name: name || existingUser.name, emailVerified: true },
        }),
        prisma.teamInvite.update({
          where: { id: invite.id },
          data: { status: "accepted" },
        }),
      ]);
      return NextResponse.json({ success: true });
    }
    return NextResponse.json({ error: "Ein Konto mit dieser E-Mail existiert bereits" }, { status: 409 });
  }

  // Create new user in the agency
  const hashedPassword = await bcrypt.hash(password, 12);
  await prisma.$transaction([
    prisma.user.create({
      data: {
        email: invite.email,
        name: name || null,
        hashedPassword,
        agencyId: invite.agencyId,
        role: "MEMBER",
        emailVerified: true, // Verified through invite link
      },
    }),
    prisma.teamInvite.update({
      where: { id: invite.id },
      data: { status: "accepted" },
    }),
  ]);

  return NextResponse.json({ success: true });
}
