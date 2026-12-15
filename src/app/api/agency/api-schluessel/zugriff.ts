import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import type { ExtendedSession } from "@/types";

/** Angemeldet; `admin` sagt, ob der Nutzer Inhaber der Agentur ist (nur der darf Schlüssel anlegen und widerrufen). */
export async function agenturNutzer(): Promise<{ error: NextResponse; agencyId?: never } | { error?: never; agencyId: string; name: string; admin: boolean }> {
  const session = await auth();
  if (!session?.user) return { error: NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 }) };
  const u = (session as ExtendedSession).user;
  return { agencyId: u.agencyId, name: (u.name ?? "").trim() || (u.email ?? "").trim() || "Agentur", admin: (u.role || "MEMBER") === "ADMIN" };
}
