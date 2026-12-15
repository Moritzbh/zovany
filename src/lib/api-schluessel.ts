/**
 * API-SCHLÜSSEL · Zugriff von außen (Claude, Skripte) per `Authorization: Bearer zv_…`.
 *
 * Ein Schlüssel gehört zu einer Agentur und trägt Rechte (heute nur `creative-matrix`). Gespeichert wird nur der
 * SHA-256 des Schlüssels; der Klartext wird genau einmal beim Anlegen gezeigt. Widerrufene Schlüssel bleiben zur
 * Nachvollziehbarkeit stehen, funktionieren aber nicht mehr.
 */
import { createHash, randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";

export const API_RECHTE = ["creative-matrix"] as const;
export type ApiRecht = (typeof API_RECHTE)[number];

const PRAEFIX = "zv_";

export function hashSchluessel(klartext: string): string {
  return createHash("sha256").update(klartext, "utf8").digest("hex");
}

export function neuerKlartext(): string {
  return PRAEFIX + randomBytes(32).toString("base64url");
}

export interface ApiSchluesselAnsicht {
  id: string;
  name: string;
  praefix: string;
  rechte: string[];
  erstelltVon: string | null;
  zuletztGenutzt: string | null;
  widerrufenAm: string | null;
  createdAt: string;
}

const SELECT = { id: true, name: true, praefix: true, rechte: true, erstelltVon: true, zuletztGenutzt: true, widerrufenAm: true, createdAt: true } as const;

function ansicht(r: { id: string; name: string; praefix: string; rechte: string[]; erstelltVon: string | null; zuletztGenutzt: Date | null; widerrufenAm: Date | null; createdAt: Date }): ApiSchluesselAnsicht {
  return {
    id: r.id,
    name: r.name,
    praefix: r.praefix,
    rechte: r.rechte,
    erstelltVon: r.erstelltVon,
    zuletztGenutzt: r.zuletztGenutzt?.toISOString() ?? null,
    widerrufenAm: r.widerrufenAm?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
  };
}

export async function listeSchluessel(agencyId: string): Promise<ApiSchluesselAnsicht[]> {
  const rows = await prisma.apiSchluessel.findMany({ where: { agencyId }, select: SELECT, orderBy: { createdAt: "desc" } });
  return rows.map(ansicht);
}

/** Legt einen Schlüssel an. Der Klartext kommt nur hier zurück. */
export async function erzeugeSchluessel(
  agencyId: string,
  name: string,
  erstelltVon: string | null,
  rechte: ApiRecht[] = ["creative-matrix"],
  oauthClientId: string | null = null,
): Promise<{ klartext: string; schluessel: ApiSchluesselAnsicht }> {
  const klartext = neuerKlartext();
  const r = await prisma.apiSchluessel.create({
    data: { agencyId, name: name.trim().slice(0, 80) || "API-Schlüssel", praefix: klartext.slice(0, 10), hash: hashSchluessel(klartext), rechte, erstelltVon, oauthClientId },
    select: SELECT,
  });
  return { klartext, schluessel: ansicht(r) };
}

export async function widerrufeSchluessel(agencyId: string, id: string): Promise<boolean> {
  const r = await prisma.apiSchluessel.updateMany({ where: { id, agencyId, widerrufenAm: null }, data: { widerrufenAm: new Date() } });
  return r.count > 0;
}

export type BearerErgebnis =
  | { art: "keiner" } // kein Bearer-Header: Sitzung prüfen
  | { art: "ungueltig" }
  | { art: "ok"; agencyId: string; schluesselId: string; name: string };

/** Liest den Bearer-Schlüssel aus der Anfrage und prüft Gültigkeit und Recht. */
export async function pruefeBearer(req: Request, recht: ApiRecht): Promise<BearerErgebnis> {
  const h = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(\S+)$/i.exec(h.trim());
  if (!m) return { art: "keiner" };
  const klartext = m[1];
  if (!klartext.startsWith(PRAEFIX) || klartext.length < 20 || klartext.length > 100) return { art: "ungueltig" };
  const r = await prisma.apiSchluessel.findUnique({
    where: { hash: hashSchluessel(klartext) },
    select: { id: true, agencyId: true, name: true, rechte: true, widerrufenAm: true, zuletztGenutzt: true },
  });
  if (!r || r.widerrufenAm || !r.rechte.includes(recht)) return { art: "ungueltig" };
  // Letzte Nutzung höchstens alle 5 Minuten schreiben
  if (!r.zuletztGenutzt || Date.now() - r.zuletztGenutzt.getTime() > 5 * 60_000) {
    await prisma.apiSchluessel.update({ where: { id: r.id }, data: { zuletztGenutzt: new Date() } }).catch(() => undefined);
  }
  return { art: "ok", agencyId: r.agencyId, schluesselId: r.id, name: r.name };
}
