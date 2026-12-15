import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { prisma } from "@/lib/prisma";
import type { VideoAnalyseDetail } from "@/types/creatives";

/**
 * GET /api/clients/[id]/creatives/video?creative=<creativeKey>
 * Videoanalyse eines Creatives (Transkript, Hook, Szenen, Merkmale) für das Detail-Panel.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: clientId } = await params;
  const z = await brandZugriff(clientId, { methode: "GET" });
  if (z.error) return z.error;

  const creativeKey = new URL(req.url).searchParams.get("creative") ?? "";
  if (!/^v:[\w-]{1,64}$/.test(creativeKey)) return NextResponse.json({ error: "Kein Video-Creative" }, { status: 400 });

  const v = await prisma.creativeVideoAnalyse.findUnique({ where: { clientId_creativeKey: { clientId, creativeKey } } });
  const detail: VideoAnalyseDetail = v
    ? {
        status: v.status === "ok" ? "ok" : v.status === "laeuft" ? "laeuft" : "fehler",
        endgueltig: v.status === "fehler" && v.versuche >= 3,
        dauerSek: v.dauerSek,
        sprache: v.sprache,
        hookText: v.hookText,
        hookBild: v.hookBild,
        hookTyp: v.hookTyp,
        format: v.format,
        transkript: Array.isArray(v.transkript) ? (v.transkript as VideoAnalyseDetail["transkript"]) : [],
        szenen: Array.isArray(v.szenen) ? (v.szenen as VideoAnalyseDetail["szenen"]) : [],
        merkmale: (v.merkmale as VideoAnalyseDetail["merkmale"]) ?? null,
        analysiertAm: v.updatedAt.toISOString(),
      }
    : { status: "offen", dauerSek: null, sprache: null, hookText: null, hookBild: null, hookTyp: null, format: null, transkript: [], szenen: [], merkmale: null, analysiertAm: null };
  return NextResponse.json(detail);
}
