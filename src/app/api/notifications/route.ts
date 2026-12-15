import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  getNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
} from "@/services/notification-service";

/**
 * GET /api/notifications
 * Fetch notifications for the logged-in user.
 * Query params: ?limit=20&unreadOnly=false
 */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const user = session.user as { id: string; agencyId: string };
  const url = new URL(req.url);
  const limit = Math.min(parseInt(url.searchParams.get("limit") || "20"), 50);
  const unreadOnly = url.searchParams.get("unreadOnly") === "true";
  const typesParam = url.searchParams.get("types");
  const types = typesParam ? typesParam.split(",").map((t) => t.trim()).filter(Boolean) : undefined;

  try {
    const [notifications, unreadCount] = await Promise.all([
      getNotifications(user.agencyId, user.id, { limit, unreadOnly, types }),
      getUnreadCount(user.agencyId, user.id),
    ]);

    return NextResponse.json({ notifications, unreadCount });
  } catch (error) {
    console.error("[Notifications] GET error:", error);
    return NextResponse.json(
      { error: "Fehler beim Laden der Benachrichtigungen" },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/notifications
 * Mark notifications as read.
 * Body: { notificationId: string } or { markAll: true }
 */
export async function PATCH(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const user = session.user as { id: string; agencyId: string };

  try {
    const body = await req.json();

    if (body.markAll) {
      await markAllAsRead(user.agencyId, user.id);
      return NextResponse.json({ success: true });
    }

    if (body.notificationId) {
      await markAsRead(body.notificationId);
      return NextResponse.json({ success: true });
    }

    return NextResponse.json(
      { error: "notificationId oder markAll erforderlich" },
      { status: 400 }
    );
  } catch (error) {
    console.error("[Notifications] PATCH error:", error);
    return NextResponse.json(
      { error: "Fehler beim Aktualisieren" },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/notifications
 * Delete notifications.
 * Body: { notificationId: string } OR { deleteRead: true } OR { deleteAll: true }
 */
export async function DELETE(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const user = session.user as { id: string; agencyId: string };

  try {
    const body = await req.json().catch(() => ({}));

    if (body.deleteAll) {
      const result = await prisma.notification.deleteMany({
        where: {
          agencyId: user.agencyId,
          OR: [{ userId: null }, { userId: user.id }],
        },
      });
      return NextResponse.json({ success: true, deleted: result.count });
    }

    if (body.deleteRead) {
      const result = await prisma.notification.deleteMany({
        where: {
          agencyId: user.agencyId,
          isRead: true,
          OR: [{ userId: null }, { userId: user.id }],
        },
      });
      return NextResponse.json({ success: true, deleted: result.count });
    }

    if (body.notificationId) {
      // Verify ownership before deleting
      const notif = await prisma.notification.findUnique({
        where: { id: body.notificationId },
        select: { agencyId: true, userId: true },
      });
      if (!notif || notif.agencyId !== user.agencyId) {
        return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });
      }
      if (notif.userId && notif.userId !== user.id) {
        return NextResponse.json({ error: "Nicht autorisiert" }, { status: 403 });
      }
      await prisma.notification.delete({ where: { id: body.notificationId } });
      return NextResponse.json({ success: true });
    }

    return NextResponse.json(
      { error: "notificationId, deleteRead oder deleteAll erforderlich" },
      { status: 400 }
    );
  } catch (error) {
    console.error("[Notifications] DELETE error:", error);
    return NextResponse.json(
      { error: "Fehler beim Löschen" },
      { status: 500 }
    );
  }
}
