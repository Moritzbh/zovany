import { NextResponse } from "next/server";
import { holeLiveSeite, liveCsp } from "@/services/seite-live-service";
import { LiveAbfrageSchema } from "@/types/seiten-analyse";
import { fehlerAntwort } from "../../kampagnen-board/zugriff";
import { kundeFuerAnalyse, parameter } from "../zugriff";

export const maxDuration = 30;
export const dynamic = "force-dynamic";

/**
 * GET /api/clients/[id]/seiten-analyse/live?seite=<Schlüssel>&geraet=handy|desktop&format=html|json
 * Die Seite frisch vom Shop, bereinigt und ohne Skripte (text/html), zum Einbetten in
 * `<iframe sandbox="allow-same-origin">`. Nur Zielseiten dieses Kunden, nur https, nie Warenkorb oder Checkout.
 * Das Dokument trägt seine eigene Content-Security-Policy: nichts wird ausgeführt, nichts gesendet, Bilder, Stile und
 * Schriften laden vom Shop. `format=json` liefert nur den Stand (`LiveStand`: Zeitpunkt, etag, Fingerabdruck, Version).
 * Fehler: `{ error }` mit 400, 401, 404, 413, 415, 502, 504.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeFuerAnalyse(req, id);
  if (k.error) return k.error;
  const p = LiveAbfrageSchema.safeParse(parameter(req));
  if (!p.success) return NextResponse.json({ error: `Ungültige Angabe: ${p.error.issues.map((i) => i.path.join(".")).join(", ")}` }, { status: 400 });
  try {
    const r = await holeLiveSeite(k.client.id, p.data.seite, p.data.geraet ?? "handy");
    if (p.data.format === "json") return NextResponse.json(r.stand, { headers: { "Cache-Control": "no-store" } });
    return new Response(r.html, { headers: liveKopf(r.stand) });
  } catch (err) {
    return fehlerAntwort(err, "Seite live");
  }
}

/** Kopfzeilen des ausgelieferten Dokuments */
function liveKopf(stand: { geladen: string; fingerabdruck: string; neueVersion: boolean }): Record<string, string> {
  return {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": liveCsp(),
    // die App verbietet sonst jedes Einbetten; dieses Dokument darf nur von Zovany selbst eingebettet werden
    "X-Frame-Options": "SAMEORIGIN",
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Zovany-Geladen": stand.geladen,
    "X-Zovany-Fingerabdruck": stand.fingerabdruck,
    "X-Zovany-Neue-Version": stand.neueVersion ? "1" : "0",
  };
}
