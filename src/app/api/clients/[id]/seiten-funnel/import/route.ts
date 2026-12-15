import { NextResponse } from "next/server";
import { tryConsume } from "@/lib/rate-limiter";
import { MAX_IMPORT_TAGE, SeitenFunnelFehler, importiereSeitenFunnel, tageZwischen } from "@/services/seiten-funnel-service";
import { importiereFaktenSicher } from "@/services/seiten-analyse-import";
import { SeitenFunnelImportSchema } from "@/types/seiten-funnel";
import { fehlerAntwort, kundeDerAgentur } from "../zugriff";

export const maxDuration = 300;

/**
 * POST /api/clients/[id]/seiten-funnel/import   { tag } oder { von, bis } (höchstens 31 Tage)
 * Liest die Tage aus PostHog (nur lesend) und ersetzt die gespeicherten Zeilen dieser Tage. Antwort je Tag:
 * Sitzungen, Zeilen, zugeordnete Käufe und welche Schritte gemessen wurden.
 *
 * Danach zieht derselbe Aufruf die Tagesfakten der Seiten-Analyse für dieselben Tage. Scheitern sie, bleibt der
 * Seiten-Funnel-Import gültig; die Antwort trägt dann `fakten: { ok: false, error }`, sonst `fakten: { ok: true, tage }`.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "POST");
  if (k.error) return k.error;
  const limit = tryConsume(`${k.client.agencyId}:${k.userId ?? "agentur"}`, "api_general");
  if (!limit.allowed) {
    return NextResponse.json({ error: "Zu viele Anfragen, bitte kurz warten" }, { status: 429, headers: { "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))) } });
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ungültiger Inhalt" }, { status: 400 });
  }
  const parsed = SeitenFunnelImportSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "tag oder von und bis im Format JJJJ-MM-TT angeben" }, { status: 400 });
  try {
    const tage = "tag" in parsed.data ? [parsed.data.tag] : tageZwischen(parsed.data.von, parsed.data.bis);
    if (!tage.length) throw new SeitenFunnelFehler("von liegt nach bis");
    if (tage.length > MAX_IMPORT_TAGE) throw new SeitenFunnelFehler(`Höchstens ${MAX_IMPORT_TAGE} Tage auf einmal importieren`);
    const ergebnis = await importiereSeitenFunnel(k.client.id, tage);
    const fakten = await importiereFaktenSicher(k.client.id, tage);
    return NextResponse.json({ ok: true, tage: ergebnis, fakten });
  } catch (err) {
    return fehlerAntwort(err, "Import");
  }
}
