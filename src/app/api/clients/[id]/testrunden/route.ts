import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { loadTestrunden, speichereRunde, type RundeEingabe } from "@/services/testrunden-service";
import { istGueltigerTag } from "@/services/tagesreport-service";

export const maxDuration = 120;

/** Zugriff auf die Brand über lib/brand-zugriff (eigene Agentur oder Freigabe); `methode` sperrt Schreiben für „ansehen“ */
async function kundeDerAgentur(clientId: string, methode: string) {
  const z = await brandZugriff(clientId, { methode });
  if (z.error) return { error: z.error };
  return { client: z.client, userId: z.user.id };
}

/** GET /api/clients/[id]/testrunden: alle Runden des Kunden, gerechnet aus den gespeicherten Tagesreports. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "GET");
  if ("error" in k) return k.error;
  try {
    const daten = await loadTestrunden(id);
    return NextResponse.json({ client: k.client, ...daten });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unbekannter Fehler";
    console.error("[Testrunden] failed", id, message);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

/**
 * POST /api/clients/[id]/testrunden: Runde anlegen oder ändern (Schlüssel entscheidet).
 * Body: { schluessel?, name, von, bis, kampagnen, hypothese?, aufbau?, ergebnis?, learning?, sortierung? }
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "POST");
  if ("error" in k) return k.error;
  const body = (await req.json().catch(() => null)) as Partial<RundeEingabe> | null;
  if (!body || typeof body.name !== "string" || !body.name.trim()) return NextResponse.json({ error: "Name fehlt" }, { status: 400 });
  if (!istGueltigerTag(body.von)) return NextResponse.json({ error: "Startdatum fehlt oder ist ungültig (JJJJ-MM-TT)" }, { status: 400 });
  if (body.bis && !istGueltigerTag(body.bis)) return NextResponse.json({ error: "Enddatum ist ungültig (JJJJ-MM-TT)" }, { status: 400 });
  if (body.bis && body.bis < body.von) return NextResponse.json({ error: "Ende liegt vor dem Start" }, { status: 400 });
  const kampagnen = Array.isArray(body.kampagnen) ? body.kampagnen.filter((x): x is string => typeof x === "string" && x.trim().length > 0).map((x) => x.trim()) : [];
  if (!kampagnen.length) return NextResponse.json({ error: "Mindestens eine Kampagne angeben" }, { status: 400 });
  const schluessel = (typeof body.schluessel === "string" && body.schluessel.trim()) || `${body.von}-${body.name}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
  const kurz = (s: unknown, max: number) => (typeof s === "string" ? s.trim().slice(0, max) || null : null);
  try {
    const rundeId = await speichereRunde(id, {
      schluessel,
      name: body.name.trim().slice(0, 120),
      von: body.von,
      bis: body.bis ?? null,
      kampagnen,
      hypothese: kurz(body.hypothese, 2000),
      aufbau: kurz(body.aufbau, 2000),
      ergebnis: kurz(body.ergebnis, 2000),
      learning: kurz(body.learning, 2000),
      sortierung: typeof body.sortierung === "number" ? body.sortierung : 0,
    });
    return NextResponse.json({ id: rundeId, schluessel, message: "Testrunde gespeichert" });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unbekannter Fehler";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
