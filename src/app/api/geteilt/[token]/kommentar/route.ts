import { NextResponse } from "next/server";
import { SnapshotFehler, kommentarAnlegen } from "@/services/creative-snapshot-service";

/**
 * POST /api/geteilt/[token]/kommentar { name, text, creativeKey?, website? }
 * Öffentlich: Leser eines geteilten Links kommentieren ohne Konto. `website` ist eine Falle für Bots (bleibt leer).
 */
/** Einfaches Limit je Instanz und IP; die harte Grenze je Link und Minute steht im Service (Datenbank). */
const jeIp = new Map<string, { n: number; bis: number }>();
function ipErlaubt(ip: string): boolean {
  const jetzt = Date.now();
  const e = jeIp.get(ip);
  if (!e || e.bis < jetzt) {
    jeIp.set(ip, { n: 1, bis: jetzt + 60_000 });
    if (jeIp.size > 5000) jeIp.clear();
    return true;
  }
  e.n++;
  return e.n <= 5;
}

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (Number(req.headers.get("content-length") ?? 0) > 8_000) return NextResponse.json({ error: "Zu groß." }, { status: 413 });
  if (!req.headers.get("content-type")?.includes("application/json")) return NextResponse.json({ error: "Nur JSON." }, { status: 415 });
  const ip = req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unbekannt";
  if (!ipErlaubt(`${ip}:${token}`)) return NextResponse.json({ error: "Bitte in einer Minute erneut versuchen." }, { status: 429 });
  const roh = await req.text();
  if (roh.length > 8_000) return NextResponse.json({ error: "Zu groß." }, { status: 413 });
  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse(roh) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Ungültige Anfrage." }, { status: 400 });
  }
  if (typeof body.website === "string" && body.website.length > 0) return NextResponse.json({ ok: true });
  try {
    const k = await kommentarAnlegen(token, body);
    return NextResponse.json(k);
  } catch (err) {
    if (err instanceof SnapshotFehler) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("[Snapshot] Kommentar", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Kommentar konnte nicht gespeichert werden." }, { status: 500 });
  }
}
