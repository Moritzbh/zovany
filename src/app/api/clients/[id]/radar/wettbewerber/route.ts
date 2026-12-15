import { NextResponse } from "next/server";
import { legeWettbewerberAn } from "@/services/radar-service";
import { fehlerAntwort, jsonBody, kundeDerAgentur } from "../_kunde";

export const maxDuration = 60;

/**
 * POST /api/clients/[id]/radar/wettbewerber
 * Body { eingabe: Seiten-Link | Ad-Library-Link mit view_all_page_id | Seiten-ID | Name, name?, notiz?, ohneSuche?, quelle? }
 * Bei einem Namen und freier Ad Library kommen erst Kandidaten zurück (`kandidaten`), angelegt wird nichts.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "POST");
  if ("error" in k) return k.error;
  const b = await jsonBody<{ eingabe: string; name: string; notiz: string; ohneSuche: boolean; quelle: string }>(req);
  const eingabe = typeof b.eingabe === "string" ? b.eingabe : "";
  const name = typeof b.name === "string" ? b.name : null;
  if (!eingabe.trim() && !name?.trim()) return NextResponse.json({ error: "Bitte einen Seiten-Link, eine Seiten-ID oder einen Namen eingeben." }, { status: 400 });
  try {
    const e = await legeWettbewerberAn(id, {
      eingabe: eingabe || name || "",
      name,
      notiz: typeof b.notiz === "string" ? b.notiz : null,
      ohneSuche: b.ohneSuche === true,
      quelle: b.quelle === "ad_library_suche" ? "ad_library_suche" : "manuell",
    });
    const message = e.wettbewerber ? (e.neu ? `${e.wettbewerber.name} wird beobachtet` : `${e.wettbewerber.name} war schon angelegt`) : "Bitte eine Seite auswählen";
    return NextResponse.json({ ...e, message }, { status: e.wettbewerber && e.neu ? 201 : 200 });
  } catch (err) {
    return fehlerAntwort(err, "Wettbewerber anlegen");
  }
}
