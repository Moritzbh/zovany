import { NextResponse } from "next/server";
import { erzeugeSchluessel, listeSchluessel } from "@/lib/api-schluessel";
import { agenturNutzer } from "./zugriff";

/** GET /api/agency/api-schluessel: Schlüssel der Agentur (ohne Klartext). */
export async function GET() {
  const n = await agenturNutzer();
  if (n.error) return n.error;
  return NextResponse.json({ schluessel: await listeSchluessel(n.agencyId), darfVerwalten: n.admin });
}

/** POST /api/agency/api-schluessel Body `{ name }`: legt einen Schlüssel an. 201 `{ klartext, schluessel }`, Klartext nur hier. */
export async function POST(req: Request) {
  const n = await agenturNutzer();
  if (n.error) return n.error;
  if (!n.admin) return NextResponse.json({ error: "Nur der Inhaber der Agentur kann API-Schlüssel anlegen" }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { name?: unknown } | null;
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (!name) return NextResponse.json({ error: "Name fehlt (z. B. „Claude Max“)" }, { status: 400 });
  const offen = (await listeSchluessel(n.agencyId)).filter((s) => !s.widerrufenAm).length;
  if (offen >= 10) return NextResponse.json({ error: "Höchstens 10 aktive Schlüssel. Erst einen widerrufen." }, { status: 400 });
  return NextResponse.json(await erzeugeSchluessel(n.agencyId, name, n.name), { status: 201 });
}
