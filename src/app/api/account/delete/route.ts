import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * POST /api/account/delete
 * DSGVO Art. 17 — Right to erasure
 *
 * Soft-deletes the user account (and agency if sole admin).
 * A cron job permanently removes soft-deleted records after 30 days.
 *
 * Body: { confirmation: "LÖSCHEN", reason?: string }
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const userId = (session.user as unknown as { id: string }).id;
  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
  const role = (session.user as unknown as { role: string }).role;

  try {
    const body = await req.json();
    const { confirmation, reason } = body;

    if (confirmation !== "LÖSCHEN") {
      return NextResponse.json(
        { error: "Bitte bestätige die Löschung mit dem Wort 'LÖSCHEN'" },
        { status: 400 }
      );
    }

    const now = new Date();

    if (role === "ADMIN") {
      // Check if there are other users in the agency
      const otherUsers = await prisma.user.count({
        where: {
          agencyId,
          id: { not: userId },
          deletedAt: null,
        },
      });

      if (otherUsers > 0) {
        return NextResponse.json(
          {
            error:
              "Du bist Admin dieser Agentur. Bitte übertrage die Admin-Rolle an ein anderes Teammitglied oder entferne alle Mitglieder, bevor du dein Konto löschst.",
          },
          { status: 409 }
        );
      }

      // Sole admin → soft-delete entire agency + user
      await prisma.$transaction([
        prisma.user.update({
          where: { id: userId },
          data: {
            deletedAt: now,
            deleteReason: reason || "Nutzer-initiierte Kontolöschung",
          },
        }),
        prisma.agency.update({
          where: { id: agencyId },
          data: { deletedAt: now },
        }),
      ]);
    } else {
      // MEMBER → soft-delete only the user
      await prisma.user.update({
        where: { id: userId },
        data: {
          deletedAt: now,
          deleteReason: reason || "Nutzer-initiierte Kontolöschung",
        },
      });
    }

    // Invalidate all sessions for this user
    await prisma.session.deleteMany({
      where: { userId },
    });

    return NextResponse.json({
      success: true,
      message:
        "Dein Konto wurde zur Löschung markiert. Alle Daten werden innerhalb von 30 Tagen endgültig gelöscht. Du wirst jetzt abgemeldet.",
    });
  } catch (error) {
    console.error(
      "Account deletion error:",
      error instanceof Error ? error.message : "Unknown error"
    );
    return NextResponse.json(
      { error: "Fehler bei der Kontolöschung. Bitte versuche es erneut." },
      { status: 500 }
    );
  }
}
