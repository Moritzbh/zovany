/**
 * BRAND-ZUGRIFF: wer darf eine Brand sehen und bearbeiten. Eine Stelle für alle Arbeitsseiten.
 *
 * Drei Rollen:
 *   agentur     Mitglied der Agentur, der die Brand gehört (wie bisher: alles)
 *   bearbeiten  Freigabe für einen fremden Account (Kunde, Freelancer, Partner): lesen und arbeiten (Plan, Kommentare,
 *               Bewertungen, Freigaben), aber keine Verbindungen und Einstellungen der Brand
 *   ansehen     Freigabe nur zum Lesen: jede schreibende Anfrage wird mit 403 abgelehnt
 *
 * Fail closed: Routen, die `brandZugriff` nicht nutzen, prüfen weiter gegen die eigene Agentur. Für Gäste antworten sie
 * also mit 404, nichts wird versehentlich freigegeben.
 *
 * `agencyId` im Ergebnis ist die Agentur der BRAND (nicht die des Nutzers). Abfragen nach der Brand-Prüfung nutzen sie,
 * damit Gäste dieselben Daten sehen wie die Agentur.
 */

import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { ExtendedSession } from "@/types";

export type ZugriffsRolle = "agentur" | "bearbeiten" | "ansehen";
export const FREIGABE_ROLLEN = ["bearbeiten", "ansehen"] as const;
export type FreigabeRolle = (typeof FREIGABE_ROLLEN)[number];

export interface Nutzer {
  id: string;
  agencyId: string;
  /** ADMIN oder MEMBER in der eigenen Agentur */
  role: string;
  name: string | null;
  email: string | null;
}

export interface BrandZugriff {
  client: { id: string; name: string; agencyId: string };
  user: Nutzer;
  rolle: ZugriffsRolle;
  /** Agentur der Brand: für alle weiteren Abfragen zur Brand */
  agencyId: string;
  /** Anzeigename für Kommentare, Bewertungen, Änderungen */
  userName: string;
}

const LESEND = new Set(["GET", "HEAD", "OPTIONS"]);

export async function aktuellerNutzer(): Promise<Nutzer | null> {
  const session = (await auth()) as ExtendedSession | null;
  const u = session?.user;
  if (!u?.id || !u.agencyId) return null;
  return { id: u.id, agencyId: u.agencyId, role: u.role || "MEMBER", name: u.name ?? null, email: u.email ?? null };
}

export function anzeigeName(u: Pick<Nutzer, "name" | "email">): string {
  return (u.name ?? "").trim() || (u.email ?? "").trim() || "Unbekannt";
}

/** Rolle eines Nutzers für eine Brand, null ohne Zugriff (rein über die Datenbank, ohne Sitzung) */
export async function rolleFuer(user: Pick<Nutzer, "id" | "agencyId">, client: { id: string; agencyId: string }): Promise<ZugriffsRolle | null> {
  if (client.agencyId === user.agencyId) return "agentur";
  const z = await prisma.brandZugang.findUnique({ where: { clientId_userId: { clientId: client.id, userId: user.id } }, select: { rolle: true } });
  if (!z) return null;
  return z.rolle === "ansehen" ? "ansehen" : "bearbeiten";
}

/**
 * Prüft Anmeldung und Zugriff auf eine Brand. `methode` ist die HTTP-Methode der Anfrage: alles außer GET, HEAD und
 * OPTIONS gilt als schreibend und ist für die Rolle „ansehen“ gesperrt. `nurAgentur` sperrt die Route für Gäste ganz
 * (Verbindungen, Einstellungen, Kosten).
 */
export async function brandZugriff(
  clientId: string,
  opt: { methode?: string; nurAgentur?: boolean } = {},
): Promise<({ error: NextResponse } & { [K in keyof BrandZugriff]?: never }) | (BrandZugriff & { error?: never })> {
  const user = await aktuellerNutzer();
  if (!user) return { error: NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 }) };
  const client = clientId ? await prisma.client.findUnique({ where: { id: clientId }, select: { id: true, name: true, agencyId: true } }) : null;
  const rolle = client ? await rolleFuer(user, client) : null;
  if (!client || !rolle || (opt.nurAgentur && rolle !== "agentur")) {
    return { error: NextResponse.json({ error: "Kunde nicht gefunden oder kein Zugriff" }, { status: 404 }) };
  }
  const schreibend = !LESEND.has((opt.methode ?? "GET").toUpperCase());
  if (schreibend && rolle === "ansehen") {
    return { error: NextResponse.json({ error: "Nur Ansehen: für diese Brand hast du keine Rechte zum Bearbeiten." }, { status: 403 }) };
  }
  return { client, user, rolle, agencyId: client.agencyId, userName: anzeigeName(user) };
}

/** Prisma-Filter: alle Brands, die ein Nutzer sehen darf (eigene Agentur plus Freigaben) */
export function sichtbareBrands(user: Pick<Nutzer, "id" | "agencyId">) {
  return { OR: [{ agencyId: user.agencyId }, { brandZugaenge: { some: { userId: user.id } } }] };
}

/** Darf der Nutzer Freigaben dieser Brand verwalten? Nur Admins der Agentur, der die Brand gehört. */
export function darfFreigebenVerwalten(z: Pick<BrandZugriff, "rolle" | "user">): boolean {
  return z.rolle === "agentur" && z.user.role === "ADMIN";
}

/** Wie lange eine Einladung per E-Mail gilt */
export const EINLADUNG_TAGE = 14;

/** Einladungs-Token werden nur als SHA-256 gespeichert */
export const einladungsHash = (token: string): string => createHash("sha256").update(token).digest("hex");
