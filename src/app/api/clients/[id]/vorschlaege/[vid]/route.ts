import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { uebernehmeVorschlag, type Entscheidung } from "@/services/growth-loop-service";
import { istGueltigerTag } from "@/services/tagesreport-service";

export const maxDuration = 120;

/**
 * PATCH /api/clients/[id]/vorschlaege/[vid]
 * Body { als: "testrunde" | "pausieren" | "verwerfen" | "erledigt", testrunde?: {...}, adId?, adName? }
 * Der Mensch entscheidet über einen Vorschlag. Erst hier passiert etwas (Testrunde anlegen, Anzeige pausieren über die Freigabe).
 */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string; vid: string }> }) {
  const { id, vid } = await params;
  const z = await brandZugriff(id, { methode: "PATCH" });
  if (z.error) return z.error;
  const userId = z.user.id;

  const body = (await req.json().catch(() => ({}))) as Partial<Entscheidung>;
  if (!body.als || !["testrunde", "pausieren", "creative", "verwerfen", "erledigt"].includes(body.als)) {
    return NextResponse.json({ error: "als muss testrunde, pausieren, creative, verwerfen oder erledigt sein" }, { status: 400 });
  }
  // Pausieren gibt die Aktion sofort frei und ändert das Werbekonto: nur die Agentur
  if (body.als === "pausieren" && z.rolle !== "agentur") return NextResponse.json({ error: "Anzeigen pausieren darf nur die Agentur der Brand." }, { status: 403 });
  if (body.testrunde?.von !== undefined && !istGueltigerTag(body.testrunde.von)) return NextResponse.json({ error: "Ungültiges Startdatum" }, { status: 400 });
  if (body.testrunde?.bis && !istGueltigerTag(body.testrunde.bis)) return NextResponse.json({ error: "Ungültiges Enddatum" }, { status: 400 });

  try {
    const v = await uebernehmeVorschlag(id, vid, userId, body as Entscheidung);
    const message = body.als === "verwerfen" ? "Vorschlag verworfen" : body.als === "testrunde" ? "Testrunde angelegt" : body.als === "pausieren" ? "Anzeige zur Pause freigegeben" : body.als === "creative" ? "Als Creative-Entwurf übernommen" : "Als erledigt markiert";
    return NextResponse.json({ vorschlag: v, message });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unbekannter Fehler";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
