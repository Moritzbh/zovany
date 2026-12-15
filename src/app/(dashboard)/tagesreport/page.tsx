"use client";

/**
 * TAGESREPORT der aktiven Brand: Meta Ads gegen den Shop je Tag.
 * Frage: Hat die Brand an diesem Tag mit Meta Geld verdient, und welche Kampagne trägt?
 * Hauptaktion im Seitenkopf: Neu ziehen. Zwei Ansichten derselben Tageszahlen: Tagesreport und Funnel-Tabelle.
 * Verbindungen und Kostenmodell liegen in den Einstellungen (/brand).
 */

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Loader2, RefreshCw } from "lucide-react";
import { Hinweis } from "@/components/app/baukasten";
import { Button } from "@/components/ui/button";
import { TagesreportView } from "@/components/features/tagesreport-view";
import { TagesreportTabs, TrackingSheet } from "@/components/features/tracking-sheet";
import { ShopifyNurKarte } from "@/components/brand/shopify-nur-karte";
import { useVerbindungen } from "@/components/brand/use-verbindungen";
import { useAktiveBrand } from "@/components/layout/brand-provider";
import { KeineBrand } from "@/components/layout/keine-brand";
import { SeitenKopf } from "@/components/layout/seiten-kopf";
import type { BrandKurz } from "@/lib/aktive-brand";
import type { Tagesreport, TagesreportVerlaufZeile } from "@/types/tagesreport";

function heuteBerlin(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date());
}

function gestern(): string {
  const d = new Date(`${heuteBerlin()}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

function TagesreportInhalt({ brand }: { brand: BrandKurz }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const heute = heuteBerlin();
  const clientId = brand.id;

  const [date, setDate] = useState<string>(() => {
    const d = searchParams.get("date");
    if (d === "heute") return heuteBerlin();
    return d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : gestern();
  });
  const [report, setReport] = useState<Tagesreport | null>(null);
  const [verlauf, setVerlauf] = useState<TagesreportVerlaufZeile[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const { meta, shopify, venon, geladen } = useVerbindungen(clientId);

  // URL spiegeln (nur das Datum, die Brand steht im Cookie)
  useEffect(() => {
    router.replace(`/tagesreport?${new URLSearchParams({ date })}`, { scroll: false });
  }, [date, router]);

  const load = useCallback(
    async (tag: string, refresh: boolean) => {
      if (refresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const q = new URLSearchParams({ date: tag, verlauf: "30" });
        if (refresh) q.set("refresh", "1");
        const res = await fetch(`/api/clients/${clientId}/tagesreport?${q}`);
        const data = await res.json();
        if (!res.ok) {
          if (data.code === "VENON_MISSING") {
            setReport(null);
            setVerlauf([]);
            setError(null);
          } else {
            // Kein alter Tag unter dem neuen Datum stehen lassen
            if (!refresh) setReport(null);
            setError(data.error || "Report konnte nicht geladen werden");
          }
          return;
        }
        setReport(data.report);
        setVerlauf(data.verlauf || []);
        setWarnings(data.warnings || []);
        if (refresh) toast.success("Neu gezogen");
      } catch {
        setError("Report konnte nicht geladen werden");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [clientId]
  );

  useEffect(() => {
    load(date, false);
  }, [date, load]);

  const venonConnected = venon?.connected ?? false;
  const shopifyConnected = shopify?.connected ?? false;
  const metaBereit = !!meta?.connected && !!meta.adAccountId;

  // Was dem Report fehlt: Meta und eine Shop-Quelle (Venon oder Shopify direkt)
  const fehlt: string[] = [];
  if (geladen && !metaBereit) fehlt.push("Meta");
  if (geladen && !venonConnected && !shopifyConnected) fehlt.push("Shopify");

  return (
    <div>
      <SeitenKopf
        titel="Tagesreport"
        text={<>Hat {brand.name} an diesem Tag mit Meta Geld verdient, und welche Kampagne trägt.</>}
        aktionen={
          venonConnected ? (
            <Button variant="outline" size="sm" onClick={() => load(date, true)} disabled={refreshing || loading}>
              {refreshing ? <Loader2 className="animate-spin" aria-hidden /> : <RefreshCw aria-hidden />}
              Neu ziehen
            </Button>
          ) : undefined
        }
      />

      {(fehlt.length > 0 || (venonConnected && venon?.connection?.lastError)) && (
        <div className="mb-6 space-y-1.5">
          {fehlt.length > 0 && (
            <Hinweis>
              {fehlt.join(" und ")} {fehlt.length > 1 ? "sind" : "ist"} noch nicht verbunden, der Report bleibt deshalb unvollständig.{" "}
              <Link href="/brand" className="font-medium text-slate-900 underline underline-offset-2 hover:text-slate-700">In den Einstellungen verbinden</Link>
            </Hinweis>
          )}
          {venonConnected && venon?.connection?.lastError && (
            <Hinweis ton="warnung">
              Letzter Fehler beim automatischen Venon-Lauf: {venon.connection.lastError}.{" "}
              <Link href="/brand" className="font-medium underline underline-offset-2">Zu den Einstellungen</Link>
            </Hinweis>
          )}
        </div>
      )}

      {geladen && !venonConnected && shopifyConnected && (
        <div className="mb-8">
          <ShopifyNurKarte clientId={clientId} date={date} />
        </div>
      )}

      <TagesreportTabs
        report={
          <TagesreportView
            report={report}
            verlauf={verlauf}
            warnings={warnings}
            loading={loading}
            error={error}
            date={date}
            heute={heute}
            onDateChange={setDate}
          />
        }
        sheet={<TrackingSheet key={clientId} clientId={clientId} highlightDate={date} />}
      />
    </div>
  );
}

function TagesreportPageInner() {
  const { brand } = useAktiveBrand();
  if (!brand) return <KeineBrand titel="Tagesreport" />;
  return <TagesreportInhalt key={brand.id} brand={brand} />;
}

export default function TagesreportPage() {
  return (
    <Suspense fallback={<div className="text-sm text-muted-foreground">Lade …</div>}>
      <TagesreportPageInner />
    </Suspense>
  );
}
