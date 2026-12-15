import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { IterationsFehler, iterationsBriefErstellen, letzterIterationsBrief } from "@/services/creative-iteration-service";
import { CREATIVE_ZEITRAEUME } from "@/types/creatives";

export const maxDuration = 60;

const KEY = /^[vikda]:[\w-]{1,80}$/;

/** Zugriff auf die Brand über lib/brand-zugriff; Brief schreiben (Claude auf Kosten der Agentur) nur für die Agentur */
async function zugang(params: Promise<{ id: string }>, methode: string, opt: { nurAgentur?: boolean } = {}) {
  const { id } = await params;
  const z = await brandZugriff(id, { methode, nurAgentur: opt.nurAgentur });
  if (z.error) return { fehler: z.error } as const;
  return { clientId: z.client.id } as const;
}

/** GET ?creative=<creativeKey>: letzter Iterations-Brief oder null. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const z = await zugang(params, "GET");
  if ("fehler" in z) return z.fehler;
  const key = new URL(req.url).searchParams.get("creative") ?? "";
  if (!KEY.test(key)) return NextResponse.json({ error: "Ungültiges Creative" }, { status: 400 });
  return NextResponse.json({ brief: await letzterIterationsBrief(z.clientId, key) });
}

/** POST { creative, tage }: neuen Iterations-Brief schreiben (Claude, sonst Gemini). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const origin = req.headers.get("origin");
  let fremd = false;
  try {
    fremd = !!origin && new URL(origin).host !== req.headers.get("host");
  } catch {
    fremd = true;
  }
  if (fremd) return NextResponse.json({ error: "Fremde Herkunft" }, { status: 403 });
  if (!req.headers.get("content-type")?.includes("application/json")) return NextResponse.json({ error: "Nur JSON." }, { status: 415 });
  const z = await zugang(params, "POST", { nurAgentur: true });
  if ("fehler" in z) return z.fehler;
  const b = (await req.json().catch(() => ({}))) as { creative?: unknown; tage?: unknown };
  const key = typeof b.creative === "string" ? b.creative : "";
  const tage = Number(b.tage);
  if (!KEY.test(key)) return NextResponse.json({ error: "Ungültiges Creative" }, { status: 400 });
  // Doppelklick-, Parallel- und Stundenlimit prüft der Service atomar (Platzhalter unter Sperre)
  try {
    const brief = await iterationsBriefErstellen(z.clientId, key, (CREATIVE_ZEITRAEUME as readonly number[]).includes(tage) ? tage : 30);
    return NextResponse.json({ brief });
  } catch (err) {
    if (err instanceof IterationsFehler) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("[Iteration]", z.clientId, key, err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Der Brief konnte nicht geschrieben werden." }, { status: 500 });
  }
}
