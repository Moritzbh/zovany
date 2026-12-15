import { NextResponse } from "next/server";
import { widerrufeSchluessel } from "@/lib/api-schluessel";
import { agenturNutzer } from "../zugriff";

/** DELETE /api/agency/api-schluessel/[schluesselId]: widerruft den Schlüssel (sofort wirksam). */
export async function DELETE(_req: Request, { params }: { params: Promise<{ schluesselId: string }> }) {
  const { schluesselId } = await params;
  const n = await agenturNutzer();
  if (n.error) return n.error;
  if (!n.admin) return NextResponse.json({ error: "Nur der Inhaber der Agentur kann API-Schlüssel widerrufen" }, { status: 403 });
  if (!(await widerrufeSchluessel(n.agencyId, schluesselId))) return NextResponse.json({ error: "Schlüssel nicht gefunden oder schon widerrufen" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
