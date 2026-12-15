import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { prisma } from "@/lib/prisma";
import { speichereUrteil } from "@/services/testrunden-service";
import { TEST_URTEILE, type TestUrteil } from "@/types/testrunden";

/** Zugriff auf die Brand über lib/brand-zugriff (eigene Agentur oder Freigabe); `methode` sperrt Schreiben für „ansehen“ */
async function rundeDerAgentur(clientId: string, rundeId: string, methode: string) {
  const z = await brandZugriff(clientId, { methode });
  if (z.error) return { error: z.error };
  const runde = await prisma.testrunde.findFirst({ where: { id: rundeId, clientId }, select: { id: true } });
  if (!runde) return { error: NextResponse.json({ error: "Testrunde nicht gefunden" }, { status: 404 }) };
  return { runde };
}

/**
 * PUT /api/clients/[id]/testrunden/[rundeId]: Urteil und Learning je Anzeige.
 * Body: { adId, anzeige, urteil: gewinner | kandidat | offen | verlierer, learning? }
 */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string; rundeId: string }> }) {
  const { id, rundeId } = await params;
  const k = await rundeDerAgentur(id, rundeId, "PUT");
  if ("error" in k) return k.error;
  const body = (await req.json().catch(() => null)) as { adId?: string; anzeige?: string; urteil?: string; learning?: string | null } | null;
  if (!body || typeof body.adId !== "string" || !body.adId) return NextResponse.json({ error: "adId fehlt" }, { status: 400 });
  if (!body.urteil || !(TEST_URTEILE as readonly string[]).includes(body.urteil)) return NextResponse.json({ error: "Urteil muss gewinner, kandidat, offen oder verlierer sein" }, { status: 400 });
  try {
    await speichereUrteil(id, rundeId, {
      adId: body.adId,
      anzeige: typeof body.anzeige === "string" ? body.anzeige.slice(0, 200) : body.adId,
      urteil: body.urteil as TestUrteil,
      learning: typeof body.learning === "string" ? body.learning.trim().slice(0, 2000) || null : null,
    });
    return NextResponse.json({ message: "Urteil gespeichert" });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unbekannter Fehler";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

/** DELETE /api/clients/[id]/testrunden/[rundeId]: Runde samt Urteilen löschen. Reports bleiben. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string; rundeId: string }> }) {
  const { id, rundeId } = await params;
  const k = await rundeDerAgentur(id, rundeId, "DELETE");
  if ("error" in k) return k.error;
  await prisma.testrunde.delete({ where: { id: rundeId } });
  return NextResponse.json({ message: "Testrunde gelöscht" });
}
