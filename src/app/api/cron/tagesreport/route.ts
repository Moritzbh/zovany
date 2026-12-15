import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  buildTagesreport,
  clientsMitVenon,
  gesternBerlin,
  heuteIn,
  kontextFuerKunde,
  saveTagesreport,
  tagVerschieben,
} from "@/services/tagesreport-service";
import { ergaenzeGespeichertenReport, importiereFuerCron } from "@/services/seiten-funnel-service";
import { importiereFaktenFuerCron } from "@/services/seiten-analyse-import";

export const maxDuration = 300;

/**
 * Cron: Tagesreport Meta gegen Shopify.
 * Läuft morgens (Vercel Cron, UTC) für alle Kunden mit Venon- oder Shopify-Verbindung und baut
 * gestern und vorgestern neu. Vorgestern noch einmal, weil Bestellungen um Mitternacht
 * und späte Erstattungen sonst fehlen. „Gestern“ gilt je Kunde in der Zone seines Shops (seit Stufe 2);
 * der Seiten-Funnel-Import rechnet weiter in Berlin.
 *
 * Seiten-Funnel (seit 28.09.2026): der PostHog-Import für gestern und vorgestern startet sofort und läuft neben den
 * Reports her, damit der Cron nicht länger dauert. Danach bekommen die eben gebauten Reports dieser Tage `seite`
 * (nur dieses Feld, aus der Datenbank).
 *
 * Seiten-Analyse (seit 29.09.2026): die Tagesfakten derselben Tage folgen direkt auf den Seiten-Funnel-Import (nicht
 * daneben, PostHog erlaubt drei Abfragen gleichzeitig je Projekt). Ihre Fehler stehen getrennt im Ergebnis und lassen
 * den Seiten-Funnel unberührt.
 */
export async function GET(req: Request) {
  const authHeader = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const started = Date.now();
  const gestern = gesternBerlin();
  const tage = [tagVerschieben(gestern, -1), gestern];
  // wirft nie, Fehler stehen im Ergebnis und an der PostHog-Verbindung
  const seitenImport = importiereFuerCron(tage).catch((err) => [
    { clientId: "", tag: "", ok: false, error: err instanceof Error ? err.message : String(err) },
  ]);
  // wirft nie, startet erst nach dem Seiten-Funnel-Import
  const faktenImport = seitenImport.then(() =>
    importiereFaktenFuerCron(tage).catch((err) => [{ clientId: "", tag: "", ok: false, error: err instanceof Error ? err.message : String(err) }]),
  );
  const clients = await clientsMitVenon();
  const results: Array<{ clientId: string; clientName: string; tag: string; ok: boolean; error?: string; nMeta?: number; spend?: number }> = [];

  // Shopify-Webhooks: Tage mit neuen Bestell- oder Erstattungsereignissen zusätzlich neu bauen (max. 7 je Kunde)
  const events = await prisma.shopifyWebhookEvent.findMany({
    where: { processedAt: null, tag: { not: null }, clientId: { not: null } },
    select: { id: true, clientId: true, tag: true },
  });
  const eventTage = new Map<string, Set<string>>();
  for (const e of events) {
    if (!e.clientId || !e.tag || e.tag > gestern) continue;
    eventTage.set(e.clientId, (eventTage.get(e.clientId) ?? new Set()).add(e.tag));
  }

  for (const client of clients) {
    let kontext: Awaited<ReturnType<typeof kontextFuerKunde>> | undefined;
    let tageKunde = tage;
    try {
      kontext = await kontextFuerKunde(client.id);
      const gesternKunde = tagVerschieben(heuteIn(kontext.zeitzone), -1);
      tageKunde = [tagVerschieben(gesternKunde, -1), gesternKunde];
    } catch (err) {
      console.error("[Tagesreport Cron] Kontext", client.name, err instanceof Error ? err.message : String(err));
    }
    const extra = [...(eventTage.get(client.id) ?? [])].filter((t) => !tageKunde.includes(t)).sort().slice(-7);
    for (const tag of [...tageKunde, ...extra]) {
      try {
        const { report } = await buildTagesreport(client.id, tag, kontext);
        await saveTagesreport(client.id, report);
        results.push({ clientId: client.id, clientName: client.name, tag, ok: true, nMeta: report.nMeta, spend: report.spend });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error("[Tagesreport Cron]", client.name, tag, message);
        await prisma.venonConnection
          .update({ where: { clientId: client.id }, data: { lastError: message.slice(0, 500) } })
          .catch(() => {});
        results.push({ clientId: client.id, clientName: client.name, tag, ok: false, error: message });
      }
    }
  }

  const verarbeitet = events
    .filter((e) => e.clientId && e.tag && results.some((r) => r.clientId === e.clientId && r.tag === e.tag && r.ok))
    .map((e) => e.id);
  if (verarbeitet.length) {
    await prisma.shopifyWebhookEvent.updateMany({ where: { id: { in: verarbeitet } }, data: { processedAt: new Date() } }).catch(() => {});
  }

  // Seiten-Funnel in die eben gebauten Reports der importierten Tage nachtragen
  const seiten = await seitenImport;
  let seitenNachgetragen = 0;
  for (const s of seiten) {
    if (!s.ok || !results.some((r) => r.ok && r.clientId === s.clientId && r.tag === s.tag)) continue;
    try {
      if (await ergaenzeGespeichertenReport(s.clientId, s.tag)) seitenNachgetragen++;
    } catch (err) {
      console.error("[Tagesreport Cron] Seiten-Funnel", s.clientId, s.tag, err instanceof Error ? err.message : String(err));
    }
  }
  for (const s of seiten.filter((x) => !x.ok)) console.error("[Tagesreport Cron] Seiten-Funnel-Import", s.clientId, s.tag, s.error);
  const fakten = await faktenImport;
  for (const f of fakten.filter((x) => !x.ok)) console.error("[Tagesreport Cron] Seiten-Analyse-Import", f.clientId, f.tag, f.error);

  return NextResponse.json({
    ok: true,
    webhookEvents: events.length,
    clients: clients.length,
    durationMs: Date.now() - started,
    results,
    seitenFunnel: { importe: seiten, nachgetragen: seitenNachgetragen },
    seitenAnalyse: { importe: fakten },
  });
}
