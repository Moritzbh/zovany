import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { kostenvoranschlag, produziere, ProduktionsFehler } from "@/services/produktion-service";
import type { ProduktionsAnfrage } from "@/types/produktion";

export const maxDuration = 60;

/**
 * Zugriff auf die Brand über lib/brand-zugriff. Produzieren läuft über das KnightVision-Guthaben der Agentur, deshalb
 * nur für die Agentur (auch der Kostenvoranschlag, er zeigt das Guthaben).
 */
async function kundeDerAgentur(clientId: string, methode: string) {
  const z = await brandZugriff(clientId, { methode, nurAgentur: true });
  if (z.error) return { error: z.error };
  return { client: z.client, userId: z.user.id };
}

function fehlerAntwort(err: unknown) {
  if (err instanceof ProduktionsFehler) return NextResponse.json({ error: err.message, code: err.code, daten: err.daten ?? null }, { status: err.status });
  const message = err instanceof Error ? err.message : "Unbekannter Fehler";
  console.error("[Produktion]", message);
  return NextResponse.json({ error: message }, { status: 500 });
}

/**
 * GET /api/clients/[id]/vorschlaege/[vid]/produzieren?art=video&sekunden=8&qualitaet=1080p&format=9:16
 * Kostenvoranschlag, kostet nichts: günstigste passende Videomodelle mit Startbild, KnightVision-Guthaben, ob ein
 * Startbild da ist. Mit art=bild die Schätzung für ein NanoBanana-Bild.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string; vid: string }> }) {
  const { id, vid } = await params;
  const k = await kundeDerAgentur(id, "GET");
  if ("error" in k) return k.error;
  const url = new URL(req.url);
  const zahl = (s: string | null) => (s === null || s === "" ? undefined : Number(s));
  try {
    const voranschlag = await kostenvoranschlag(id, vid, {
      art: url.searchParams.get("art") ?? "video",
      sekunden: zahl(url.searchParams.get("sekunden")),
      qualitaet: url.searchParams.get("qualitaet") ?? undefined,
      format: url.searchParams.get("format") ?? undefined,
    });
    return NextResponse.json(voranschlag);
  } catch (err) {
    return fehlerAntwort(err);
  }
}

/**
 * POST /api/clients/[id]/vorschlaege/[vid]/produzieren
 * Body { art: "bild" | "video", modell?, sekunden?, qualitaet?, format?, bestaetigteCredits? }
 * Legt bei Bedarf den Creative-Entwurf an und startet die Produktion. Video nur mit bestätigten Credits
 * (mindestens die aktuelle Schätzung), sonst 409 mit dem neuen Voranschlag in `daten`.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string; vid: string }> }) {
  const { id, vid } = await params;
  const k = await kundeDerAgentur(id, "POST");
  if ("error" in k) return k.error;
  const body = (await req.json().catch(() => ({}))) as Partial<ProduktionsAnfrage>;
  if (body.art !== "bild" && body.art !== "video") return NextResponse.json({ error: "art muss bild oder video sein" }, { status: 400 });
  try {
    const ergebnis = await produziere(id, vid, k.userId, {
      art: body.art,
      modell: typeof body.modell === "string" ? body.modell : undefined,
      sekunden: body.sekunden === undefined ? undefined : Number(body.sekunden),
      qualitaet: body.qualitaet,
      format: body.format,
      bestaetigteCredits: body.bestaetigteCredits === undefined || body.bestaetigteCredits === null ? undefined : Number(body.bestaetigteCredits),
    });
    return NextResponse.json(ergebnis, { status: 202 });
  } catch (err) {
    return fehlerAntwort(err);
  }
}
