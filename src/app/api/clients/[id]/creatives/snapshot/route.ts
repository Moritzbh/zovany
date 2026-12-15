import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { AUFSTEIGEND_ZUERST, FORMATE, SORT_FELDER, STATUS, STUFEN, waehle, type Ansicht } from "@/lib/creative-ansicht";
import { SnapshotFehler, snapshotErstellen, snapshotLoeschen, snapshotsListe } from "@/services/creative-snapshot-service";
import { CREATIVE_ZEITRAEUME, type CreativeZeitraum } from "@/types/creatives";

export const maxDuration = 60;

/** Schreibende Anfragen nur als JSON und nur von der eigenen Seite (zusätzlich zu SameSite-Cookies). */
function eigeneHerkunft(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.get("host");
  } catch {
    return false;
  }
}

/**
 * Zugriff auf die Brand über lib/brand-zugriff. Öffentliche Links anlegen und löschen nur für die Agentur: ein Link gibt
 * Daten der Brand ohne Anmeldung nach außen, das entscheidet die Agentur, nicht ein Gast.
 */
async function zugang(params: Promise<{ id: string }>, methode: string, opt: { nurAgentur?: boolean } = {}) {
  const { id: clientId } = await params;
  const z = await brandZugriff(clientId, { methode, nurAgentur: opt.nurAgentur });
  if (z.error) return { fehler: z.error } as const;
  return { client: { id: z.client.id, name: z.client.name }, agencyId: z.agencyId, userId: z.user.id } as const;
}

/** GET: geteilte Links der Brand. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const z = await zugang(params, "GET");
  if ("fehler" in z) return z.fehler;
  return NextResponse.json({ links: await snapshotsListe(z.client.id) });
}

/** POST { ansicht, titel, notiz, ohneProfit }: neuen Snapshot anlegen, Antwort { token }. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!eigeneHerkunft(req)) return NextResponse.json({ error: "Fremde Herkunft" }, { status: 403 });
  if (!req.headers.get("content-type")?.includes("application/json")) return NextResponse.json({ error: "Nur JSON." }, { status: 415 });
  const z = await zugang(params, "POST", { nurAgentur: true });
  if ("fehler" in z) return z.fehler;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const a = (body.ansicht ?? {}) as Record<string, unknown>;
  const tage = Number(a.tage);
  const sort = waehle(SORT_FELDER, a.sort, "spend");
  const ansicht: Ansicht = {
    tage: ((CREATIVE_ZEITRAEUME as readonly number[]).includes(tage) ? tage : 30) as CreativeZeitraum,
    stufe: waehle(STUFEN, a.stufe, "alle"),
    status: waehle(STATUS, a.status, "alle"),
    format: waehle(FORMATE, a.format, "alle"),
    sort,
    ab: typeof a.ab === "boolean" ? a.ab : !AUFSTEIGEND_ZUERST.includes(sort),
  };
  const titel = typeof body.titel === "string" && body.titel.trim() ? body.titel.trim().slice(0, 120) : `Creatives ${z.client.name}`;
  const notiz = typeof body.notiz === "string" && body.notiz.trim() ? body.notiz.trim().slice(0, 1000) : null;
  try {
    const r = await snapshotErstellen({ clientId: z.client.id, agencyId: z.agencyId, userId: z.userId, ansicht, titel, notiz, ohneProfit: body.ohneProfit === true });
    return NextResponse.json(r);
  } catch (err) {
    if (err instanceof SnapshotFehler) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("[Snapshot] erstellen", z.client.id, err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Link konnte nicht erstellt werden." }, { status: 500 });
  }
}

/** DELETE ?token=: Link löschen, danach für alle ungültig. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!eigeneHerkunft(req)) return NextResponse.json({ error: "Fremde Herkunft" }, { status: 403 });
  const z = await zugang(params, "DELETE", { nurAgentur: true });
  if ("fehler" in z) return z.fehler;
  const token = new URL(req.url).searchParams.get("token") ?? "";
  const ok = await snapshotLoeschen(z.client.id, token);
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Link nicht gefunden" }, { status: 404 });
}
