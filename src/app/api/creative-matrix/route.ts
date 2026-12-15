import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { pruefeBearer } from "@/lib/api-schluessel";
import type { ExtendedSession } from "@/types";

/**
 * GET /api/creative-matrix
 * Einstieg für API-Nutzer (Claude, Skripte): Kunden der Agentur und die Endpunkte. Sitzung oder API-Schlüssel.
 */
export async function GET(req: Request) {
  const b = await pruefeBearer(req, "creative-matrix");
  if (b.art === "ungueltig") return NextResponse.json({ error: "API-Schlüssel ungültig, widerrufen oder ohne Recht creative-matrix" }, { status: 401 });
  let agencyId: string;
  if (b.art === "ok") agencyId = b.agencyId;
  else {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
    agencyId = (session as ExtendedSession).user.agencyId;
  }
  const kunden = await prisma.client.findMany({
    where: { agencyId },
    select: { id: true, name: true, _count: { select: { creativeMatrixZeilen: true } } },
    orderBy: { name: "asc" },
  });
  const basis = "/api/clients/{kundeId}/creative-matrix";
  return NextResponse.json({
    kunden: kunden.map((k) => ({ id: k.id, name: k.name, zeilen: k._count.creativeMatrixZeilen })),
    endpunkte: [
      { methode: "GET", pfad: basis, zweck: "Spalten, Zeilen (mit lesbaren Werten, Anzeige, Spend-Anteil 28 Tage) und Auswertung" },
      { methode: "PUT", pfad: `${basis}/spalten`, body: "{ version, spalten }", zweck: "Spalten ändern (Versionsschutz, 409 bei Konflikt)" },
      { methode: "POST", pfad: `${basis}/zeilen`, body: "{ zeilen: [{ titel?, monat?, adId?, kennung?, notiz?, werte? }], optionenErgaenzen? }", zweck: "Creatives anlegen; werte per Spalten-ID oder -Name, Auswahl per Options-ID oder -Name" },
      { methode: "PATCH", pfad: `${basis}/zeilen/{zeileId}`, body: "{ werte?, titel?, monat?, adId?, kennung?, notiz?, optionenErgaenzen? }", zweck: "Zeile ändern, werte werden zusammengeführt, null leert" },
      { methode: "DELETE", pfad: `${basis}/zeilen/{zeileId}`, zweck: "Zeile löschen" },
      { methode: "POST", pfad: `${basis}/uebernehmen`, body: "{ seit?, nurMitSpend? }", zweck: "Importierte Meta-Anzeigen ohne Zeile als Zeilen anlegen (Angebot, Funnel-Stufe, Format usw. ohne KI vorbefüllt)" },
      { methode: "POST", pfad: `${basis}/ausfuellen`, body: "{ zeilenIds?, erneut? }", zweck: "Leere Zellen füllen: Regeln, dann Claude (Avatar, Motiv, Emotion …); bei offen > 0 erneut aufrufen" },
    ],
  });
}
