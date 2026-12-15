import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendEmail, BASE_URL } from "@/lib/email";
import { teamInvitationEmail } from "@/lib/email-templates/team-invitation";

type ExtSession = { user: { id: string; agencyId: string; role?: string; name?: string | null } };

async function getSessionWithRole(): Promise<{ session: ExtSession; role: string } | null> {
  const session = (await auth()) as ExtSession | null;
  if (!session?.user?.agencyId) return null;
  // Role from JWT token
  const role = session.user.role || "MEMBER";
  return { session, role };
}

// GET /api/team — list members + pending invites
export async function GET() {
  const result = await getSessionWithRole();
  if (!result) return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  const { session, role } = result;

  const [members, invites] = await Promise.all([
    prisma.user.findMany({
      where: { agencyId: session.user.agencyId, deletedAt: null },
      select: { id: true, email: true, name: true, role: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.teamInvite.findMany({
      where: { agencyId: session.user.agencyId, status: "pending" },
      select: { id: true, email: true, createdAt: true, expiresAt: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  return NextResponse.json({ members, invites, currentUserRole: role });
}

// POST /api/team — invite a new member (ADMIN only)
export async function POST(req: Request) {
  const result = await getSessionWithRole();
  if (!result) return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  const { session, role } = result;

  if (role !== "ADMIN") {
    return NextResponse.json({ error: "Nur der Inhaber kann Teammitglieder einladen" }, { status: 403 });
  }

  const { email } = await req.json();
  if (!email || typeof email !== "string") {
    return NextResponse.json({ error: "E-Mail erforderlich" }, { status: 400 });
  }

  const normalizedEmail = email.toLowerCase().trim();

  // Check if user already exists in this agency
  const existingUser = await prisma.user.findFirst({
    where: { email: normalizedEmail, agencyId: session.user.agencyId, deletedAt: null },
  });
  if (existingUser) {
    return NextResponse.json({ error: "Diese Person ist bereits Teammitglied" }, { status: 409 });
  }

  // Check if user exists in another agency
  const userInOtherAgency = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });
  if (userInOtherAgency && userInOtherAgency.agencyId !== session.user.agencyId) {
    return NextResponse.json({ error: "Diese E-Mail ist bereits bei einer anderen Agentur registriert" }, { status: 409 });
  }

  // Upsert invite (refresh if already pending)
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days
  const invite = await prisma.teamInvite.upsert({
    where: { agencyId_email: { agencyId: session.user.agencyId, email: normalizedEmail } },
    update: { status: "pending", expiresAt, invitedById: session.user.id },
    create: {
      agencyId: session.user.agencyId,
      email: normalizedEmail,
      invitedById: session.user.id,
      expiresAt,
    },
  });

  // Get agency name for email
  const agency = await prisma.agency.findUnique({
    where: { id: session.user.agencyId },
    select: { name: true },
  });

  // Send invitation email
  try {
    const inviteUrl = `${BASE_URL}/invite/${invite.token}`;
    const template = teamInvitationEmail({
      agencyName: agency?.name || "Deine Agentur",
      inviterName: session.user.name || "Ein Teammitglied",
      inviteUrl,
    });
    await sendEmail({ to: normalizedEmail, subject: template.subject, html: template.html });
  } catch (emailErr) {
    console.error("[team-invite] Email error:", emailErr);
  }

  return NextResponse.json({ invite: { id: invite.id, email: invite.email, expiresAt: invite.expiresAt } });
}

// DELETE /api/team — remove member or cancel invite (ADMIN only)
export async function DELETE(req: Request) {
  const result = await getSessionWithRole();
  if (!result) return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  const { session, role } = result;

  if (role !== "ADMIN") {
    return NextResponse.json({ error: "Nur der Inhaber kann Teammitglieder verwalten" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const memberId = searchParams.get("memberId");
  const inviteId = searchParams.get("inviteId");

  if (inviteId) {
    await prisma.teamInvite.deleteMany({
      where: { id: inviteId, agencyId: session.user.agencyId },
    });
    return NextResponse.json({ success: true });
  }

  if (memberId) {
    if (memberId === session.user.id) {
      return NextResponse.json({ error: "Du kannst dich nicht selbst entfernen" }, { status: 400 });
    }
    // Soft-delete the member
    await prisma.user.updateMany({
      where: { id: memberId, agencyId: session.user.agencyId },
      data: { deletedAt: new Date(), deleteReason: "Vom Admin entfernt" },
    });
    return NextResponse.json({ success: true });
  }

  return NextResponse.json({ error: "memberId oder inviteId erforderlich" }, { status: 400 });
}
