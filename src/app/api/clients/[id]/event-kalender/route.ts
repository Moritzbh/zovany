import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { EventKalenderFehler, ladeEventKalender, loescheAnlass, speichereAnlass, speichereAnlassKampagnen, speichereMarkt } from "@/services/event-kalender-service";
import { AnlassEingabeSchema, MarktEingabeSchema } from "@/types/event-kalender";

/** Zugriff auf die Brand über lib/brand-zugriff (eigene Agentur oder Freigabe); `methode` sperrt Schreiben für „ansehen“ */
async function kundeDerAgentur(clientId: string, methode: string) {
  const z = await brandZugriff(clientId, { methode });
  if (z.error) return { error: z.error };
  return { client: z.client, userId: z.user.id };
}

function antwortFehler(err: unknown, clientId: string) {
  if (err instanceof EventKalenderFehler) return NextResponse.json({ error: err.message }, { status: err.status });
  const message = err instanceof Error ? err.message : "Unbekannter Fehler";
  console.error("[Event-Kalender] failed", clientId, message);
  return NextResponse.json({ error: "Der Event-Kalender konnte nicht geladen werden" }, { status: 502 });
}

/** GET /api/clients/[id]/event-kalender: Markt, kommende und vergangene Anlässe, Vorlagen. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "GET");
  if ("error" in k) return k.error;
  try {
    return NextResponse.json(await ladeEventKalender(id));
  } catch (err) {
    return antwortFehler(err, id);
  }
}

/** POST: Entscheidung zu einem Katalogtermin speichern oder eigenen Anlass anlegen und ändern. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "POST");
  if ("error" in k) return k.error;
  const p = AnlassEingabeSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: p.error.issues[0]?.message ?? "Ungültige Eingabe" }, { status: 400 });
  try {
    const { kampagnen, ...anlass } = p.data;
    const zeilenId = await speichereAnlass(id, anlass);
    if (kampagnen) {
      // dieselbe Kennung wie Anlass.id in der Ansicht
      const anlassId = anlass.schluessel ? `${anlass.schluessel}:${anlass.jahr}:${anlass.von}` : `eigen:${zeilenId}`;
      await speichereAnlassKampagnen(id, anlassId, kampagnen, k.userId);
    }
    return NextResponse.json({ id: zeilenId, kalender: await ladeEventKalender(id) });
  } catch (err) {
    return antwortFehler(err, id);
  }
}

/** PUT: Markt von Hand festlegen, leere Liste stellt auf automatisch zurück. */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "PUT");
  if ("error" in k) return k.error;
  const p = MarktEingabeSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Länder als zweistellige Codes angeben, zum Beispiel DE oder US" }, { status: 400 });
  try {
    await speichereMarkt(id, p.data.laender);
    return NextResponse.json({ kalender: await ladeEventKalender(id) });
  } catch (err) {
    return antwortFehler(err, id);
  }
}

/** DELETE ?anlass=<id>: eigenen Anlass löschen oder Entscheidung zu einem Katalogtermin zurücksetzen. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "DELETE");
  if ("error" in k) return k.error;
  const anlass = new URL(req.url).searchParams.get("anlass");
  if (!anlass) return NextResponse.json({ error: "Anlass fehlt" }, { status: 400 });
  try {
    await loescheAnlass(id, anlass, k.userId);
    return NextResponse.json({ kalender: await ladeEventKalender(id) });
  } catch (err) {
    return antwortFehler(err, id);
  }
}
