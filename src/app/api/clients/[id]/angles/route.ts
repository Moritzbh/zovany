import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { ladeAngles, ladeProfilAngles } from "@/services/angle-einordnung";

/**
 * GET /api/clients/[id]/angles
 * Angle je Anzeige mit Anzeigenname, Kampagne, Quelle (vorschlag, claude, manuell) und die Angles des Markenprofils.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const z = await brandZugriff(id, { methode: "GET" });
  if (z.error) return z.error;
  const [anzeigen, profil] = await Promise.all([ladeAngles(id), ladeProfilAngles(id)]);
  return NextResponse.json({ profilAngles: profil?.map((a) => a.name) ?? null, anzeigen });
}
