import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { ladeJobs } from "@/services/produktion-service";

/**
 * GET /api/clients/[id]/produktion?vorschlaege=id1,id2
 * Produktionsaufträge (Bild, Video) des Kunden, neueste zuerst, optional nur für bestimmte Vorschläge.
 * Liest nur, fragt keinen Anbieter ab (dafür /produktion/[jobId]).
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const z = await brandZugriff(id, { methode: "GET" });
  if (z.error) return z.error;
  const url = new URL(req.url);
  const vorschlaege = url.searchParams.get("vorschlaege");
  const jobs = await ladeJobs(id, { vorschlagIds: vorschlaege ? vorschlaege.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 100) : undefined });
  return NextResponse.json({ jobs });
}
