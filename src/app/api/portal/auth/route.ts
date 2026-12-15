import { NextResponse } from "next/server";
import {
  createPortalSession,
  setPortalPassword,
  verifyPortalToken,
  getPortalCookieName,
} from "@/lib/portal-auth";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { token, email, password, action } = body;

    if (!token || !password || !email) {
      return NextResponse.json(
        { error: "Token, E-Mail und Passwort erforderlich" },
        { status: 400 }
      );
    }

    const normalizedEmail = email.toLowerCase().trim();

    if (action === "set-password") {
      if (!password || typeof password !== "string" || password.length < 10) {
        return NextResponse.json(
          { error: "Passwort muss mindestens 10 Zeichen lang sein" },
          { status: 400 }
        );
      }
      if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
        return NextResponse.json(
          { error: "Passwort muss Groß-/Kleinbuchstaben und eine Zahl enthalten" },
          { status: 400 }
        );
      }

      const portalAccess = await verifyPortalToken(token);
      if (!portalAccess) {
        return NextResponse.json(
          { error: "Ungültiger Portal-Zugang" },
          { status: 404 }
        );
      }

      // Find the invited user by email
      const user = portalAccess.users.find(
        (u) => u.email.toLowerCase() === normalizedEmail
      );
      if (!user) {
        return NextResponse.json(
          { error: "Kein Zugang für diese E-Mail-Adresse" },
          { status: 404 }
        );
      }

      if (user.passwordHash) {
        return NextResponse.json(
          { error: "Passwort wurde bereits gesetzt" },
          { status: 400 }
        );
      }

      const updated = await setPortalPassword(token, normalizedEmail, password);
      if (!updated) {
        return NextResponse.json(
          { error: "Fehler beim Setzen des Passworts" },
          { status: 500 }
        );
      }

      // Auto-login after setting password
      const jwt = await createPortalSession(token, normalizedEmail, password);
      if (!jwt) {
        return NextResponse.json(
          { error: "Fehler beim Erstellen der Sitzung" },
          { status: 500 }
        );
      }

      const response = NextResponse.json({ success: true });
      response.cookies.set(getPortalCookieName(), jwt, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 60 * 60 * 24 * 7, // 7 days
        path: "/",
      });

      return response;
    }

    if (action === "login") {
      const jwt = await createPortalSession(token, normalizedEmail, password);
      if (!jwt) {
        return NextResponse.json(
          { error: "Ungültige Anmeldedaten" },
          { status: 401 }
        );
      }

      const response = NextResponse.json({ success: true });
      response.cookies.set(getPortalCookieName(), jwt, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 60 * 60 * 24 * 7,
        path: "/",
      });

      return response;
    }

    return NextResponse.json(
      { error: "Ungültige Aktion" },
      { status: 400 }
    );
  } catch {
    console.error("Portal auth error occurred");
    return NextResponse.json(
      { error: "Serverfehler" },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  const response = NextResponse.json({ success: true });
  response.cookies.set(getPortalCookieName(), "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 0,
    path: "/",
  });
  return response;
}
