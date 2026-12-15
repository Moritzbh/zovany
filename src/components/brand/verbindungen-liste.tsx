"use client";

/**
 * VERBINDUNGEN der aktiven Brand als ruhige Liste in zwei Gruppen (Grundlage, Ergänzungen):
 * je Dienst eine Zeile mit Status, aufklappbar für Verbinden, Import, Neu verbinden und Trennen.
 * Welche Zeile offen ist, steuert die Seite (der nächste Schritt im Seitenkopf öffnet seine Zeile).
 */

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { MetaConnectButton } from "@/components/clients/meta-connect-button";
import { ImportZeile } from "@/components/clients/client-anschluss";
import { MetaHealthPanel } from "@/components/features/meta-health-panel";
import { ShopifyVerbinden } from "@/components/features/shopify-verbinden";
import { VenonKostenSchluessel } from "@/components/features/venon-kosten-schluessel";
import { PosthogVerbindenDialog } from "@/components/features/kampagnen-board/seiten-funnel/verbinden-dialog";
import { importAnstossen, siebenTage, tagVerschieben } from "@/components/features/kampagnen-board/seiten-funnel/daten";
import { cn } from "@/lib/utils";
import { KlaviyoVerbinden, SellerboardVerbinden, VenonVerbinden } from "./verbinden-formulare";
import { kurzZeit } from "./typen";
import type { Eintrag, Schluessel, Zustand } from "./stand";
import { SlackVerbinden } from "./slack-verbinden";
import type { Verbindungen } from "./use-verbindungen";

const STATUS: Record<Zustand, { punkt: string; text: string; farbe: string }> = {
  verbunden: { punkt: "bg-emerald-500", text: "verbunden", farbe: "text-slate-600" },
  warnung: { punkt: "bg-amber-500", text: "prüfen", farbe: "text-amber-800" },
  fehlt: { punkt: "bg-red-500", text: "fehlt", farbe: "font-medium text-slate-900" },
  offen: { punkt: "bg-slate-300", text: "nicht verbunden", farbe: "text-slate-400" },
  unbekannt: { punkt: "bg-slate-200", text: "unbekannt", farbe: "text-slate-400" },
};

function Zeile({
  eintrag,
  geladen,
  detail,
  offen,
  onToggle,
  children,
}: {
  eintrag: Eintrag;
  geladen: boolean;
  detail?: React.ReactNode;
  offen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  const s = STATUS[eintrag.zustand];
  const panelId = `verbindung-${eintrag.schluessel}-inhalt`;
  return (
    <li id={`verbindung-${eintrag.schluessel}`} className="scroll-mt-24">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={offen}
        aria-controls={panelId}
        className={cn(
          "flex w-full items-start gap-3 px-1 py-3 text-left transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-300 sm:px-3",
          offen && "bg-slate-50"
        )}
      >
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
            <span className="text-[14px] font-semibold text-slate-900">{eintrag.name}</span>
            <span className="text-[13px] text-slate-500">{eintrag.zweck}</span>
          </span>
          {(detail || eintrag.warnung) && (
            <span className="mt-0.5 block text-[12px] text-slate-500 [overflow-wrap:anywhere]">
              {detail}
              {eintrag.warnung && (
                <span className="text-amber-800">
                  {detail ? ". " : ""}
                  {eintrag.warnung}
                </span>
              )}
            </span>
          )}
        </span>
        <span className="flex shrink-0 items-center gap-2 pt-0.5 text-[12px]">
          <span className={cn("h-2 w-2 shrink-0 rounded-full", geladen ? s.punkt : "bg-slate-200")} aria-hidden />
          <span className={geladen ? s.farbe : "text-slate-400"}>{geladen ? s.text : "prüfe …"}</span>
          <ChevronDown className={cn("h-4 w-4 text-slate-400 transition-transform motion-reduce:transition-none", offen && "rotate-180")} aria-hidden />
        </span>
      </button>
      {offen && (
        <div id={panelId} className="space-y-5 bg-slate-50 px-1 pb-5 pt-2 sm:px-3">
          {children}
        </div>
      )}
    </li>
  );
}

/** Feine Trennlinie mit kleiner Überschrift innerhalb einer aufgeklappten Zeile */
function Teil({ titel, children }: { titel?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2 border-t border-slate-200/70 pt-4 first:border-t-0 first:pt-0">
      {titel && <h3 className="text-[13px] font-semibold text-slate-700">{titel}</h3>}
      {children}
    </div>
  );
}

function Trennen({ label, frage, url, onDone }: { label: string; frage: string; url: string; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="text-red-600 hover:text-red-700"
      disabled={busy}
      onClick={async () => {
        if (!confirm(frage)) return;
        setBusy(true);
        try {
          const res = await fetch(url, { method: "DELETE" });
          if (!res.ok) throw new Error();
          toast.success(`${label} getrennt`);
          onDone();
        } catch {
          toast.error(`${label} konnte nicht getrennt werden`);
        } finally {
          setBusy(false);
        }
      }}
    >
      {label} trennen
    </Button>
  );
}

/** Technische Details zu Meta (Token, IDs, Pixel, Protokoll) erst auf Anforderung; die Karten des Panels verlieren hier ihren Rahmen. */
function MetaDetails({ clientId }: { clientId: string }) {
  const [offen, setOffen] = useState(false);
  return (
    <div>
      <button
        type="button"
        onClick={() => setOffen((o) => !o)}
        aria-expanded={offen}
        className="inline-flex items-center gap-1 text-[12px] font-medium text-slate-500 hover:text-slate-900"
      >
        <ChevronDown className={cn("h-3.5 w-3.5 transition-transform motion-reduce:transition-none", offen && "rotate-180")} aria-hidden />
        Technische Details: Token, Pixel, Protokoll
      </button>
      {offen && (
        <div className="mt-3 [&_.rounded-2xl]:rounded-none [&_.rounded-2xl]:border-0 [&_.rounded-2xl]:bg-transparent [&_.rounded-2xl]:p-0 [&_.rounded-2xl]:shadow-none">
          <MetaHealthPanel clientId={clientId} />
        </div>
      )}
    </div>
  );
}

function heuteBerlin(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export function VerbindungenListe({
  clientId,
  kunde,
  v,
  eintraege,
  geladen,
  neuLaden,
  offen,
  setOffen,
}: {
  clientId: string;
  kunde: string;
  v: Verbindungen;
  eintraege: Eintrag[];
  geladen: boolean;
  neuLaden: () => void;
  offen: Schluessel | null;
  setOffen: (k: Schluessel | null) => void;
}) {
  const [shopifyForm, setShopifyForm] = useState(false);
  const [posthogDialog, setPosthogDialog] = useState(false);
  const umschalten = (k: Schluessel) => setOffen(offen === k ? null : k);
  const basis = `/api/clients/${clientId}`;
  const e = Object.fromEntries(eintraege.map((x) => [x.schluessel, x])) as Record<Schluessel, Eintrag>;

  const { meta, shopify, venon, sellerboard, klaviyo, posthog, slack } = v;
  const zeile = (k: Schluessel) => ({ eintrag: e[k], geladen, offen: offen === k, onToggle: () => umschalten(k) });

  async function nachPosthog() {
    neuLaden();
    // Wie im Kampagnen-Board: nach dem Verbinden gleich die letzten sieben Tage bis gestern importieren
    const tage = siebenTage(tagVerschieben(heuteBerlin(), -1));
    if (!tage) return;
    try {
      await importAnstossen(clientId, tage.von, tage.bis);
      toast.success("PostHog verbunden, die letzten sieben Tage sind importiert");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Import fehlgeschlagen");
    } finally {
      neuLaden();
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="mb-1 text-[13px] font-semibold text-slate-700">Grundlage</h3>
        <ul className="divide-y divide-slate-200 border-y border-slate-200">
          <Zeile
            {...zeile("meta")}
            detail={meta?.connected && meta.adAccountId ? `Werbekonto ${meta.adAccountId}` : undefined}
          >
            <Teil>
              <div className="[&>div:first-child]:mt-0">
                <MetaConnectButton clientId={clientId} onConnectionChange={neuLaden} />
              </div>
            </Teil>
            {meta?.connected && meta.adAccountId && (
              <Teil titel="Import">
                <ImportZeile
                  ohneRahmen
                  clientId={clientId}
                  endpoint="meta-import"
                  titel="Anzeigen und Tageszahlen"
                  hinweis="Läuft nach dem Verbinden von selbst und danach jede Nacht. Alle Anzeigen mit Text, Bild, Video und Aufschlüsselungen."
                />
              </Teil>
            )}
            {meta?.connected && (
              <Teil>
                <MetaDetails clientId={clientId} />
              </Teil>
            )}
          </Zeile>

          <Zeile
            {...zeile("shopify")}
            detail={
              shopify?.connected
                ? [
                    shopify.connection?.shopName || shopify.connection?.shopDomain,
                    shopify.connection?.installVia === "oauth" ? "über die Zovany-App" : "per Token",
                    shopify.connection?.installVia === "oauth" && shopify.connection?.webhooksAt ? "Webhooks aktiv" : null,
                  ]
                    .filter(Boolean)
                    .join(", ")
                : undefined
            }
          >
            {shopify?.connected && !shopifyForm ? (
              <>
                <Teil titel="Import">
                  <ImportZeile
                    ohneRahmen
                    clientId={clientId}
                    endpoint="shopify-import"
                    titel="Produkte und Bestellungen"
                    hinweis="Läuft nach dem Verbinden von selbst und danach jede Nacht. Produkte, Varianten, Einkaufspreise, Kollektionen, Bestellungen der letzten 60 Tage."
                  />
                </Teil>
                <Teil>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => setShopifyForm(true)}>
                      Neu verbinden
                    </Button>
                    <Trennen label="Shopify" frage="Shopify trennen? Importierte Produkte, Bestellungen und Reports bleiben erhalten." url={`${basis}/shopify`} onDone={neuLaden} />
                  </div>
                </Teil>
              </>
            ) : (
              <Teil>
                <ShopifyVerbinden
                  ohneRahmen
                  clientId={clientId}
                  appKonfiguriert={!!shopify?.appKonfiguriert}
                  appScopes={shopify?.appScopes || []}
                  onConnected={() => {
                    setShopifyForm(false);
                    neuLaden();
                  }}
                />
                {shopifyForm && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => setShopifyForm(false)}>
                    Abbrechen
                  </Button>
                )}
              </Teil>
            )}
          </Zeile>
        </ul>
      </div>

      <div>
        <h3 className="text-[13px] font-semibold text-slate-700">Ergänzungen</h3>
        <p className="mb-1 text-[12px] text-slate-500">Freiwillig. Jede schärft eine Zahl im Tagesreport oder im Kampagnen-Board.</p>
        <ul className="divide-y divide-slate-200 border-y border-slate-200">
          <Zeile
            {...zeile("venon")}
            detail={
              venon?.connected
                ? [
                    venon.connection?.shopHandle && `Shop ${venon.connection.shopHandle}`,
                    venon.connection?.lastSyncAt && `zuletzt ${kurzZeit(venon.connection.lastSyncAt)}`,
                    venon.hasCostKey && "Schlüssel zum Schreiben hinterlegt",
                  ]
                    .filter(Boolean)
                    .join(", ") || undefined
                : venon
                  ? "Ohne Venon rechnet der Tagesreport direkt mit Shopify."
                  : undefined
            }
          >
            {venon?.connected ? (
              <>
                <Teil>
                  <VenonKostenSchluessel clientId={clientId} vorhanden={!!venon.hasCostKey} onGespeichert={neuLaden} />
                </Teil>
                <Teil>
                  <Trennen label="Venon" frage="Venon trennen? Der Schlüssel wird gelöscht, gespeicherte Reports bleiben erhalten." url={`${basis}/venon`} onDone={neuLaden} />
                </Teil>
              </>
            ) : (
              <Teil>
                <VenonVerbinden clientId={clientId} onConnected={neuLaden} />
              </Teil>
            )}
          </Zeile>

          <Zeile
            {...zeile("sellerboard")}
            detail={
              sellerboard?.connected
                ? `${sellerboard.tage} Tage im Feed${sellerboard.connection?.lastSyncAt ? `, zuletzt ${kurzZeit(sellerboard.connection.lastSyncAt)}` : ""}`
                : undefined
            }
          >
            <Teil>
              <SellerboardVerbinden clientId={clientId} onConnected={neuLaden} />
            </Teil>
            {sellerboard?.connected && (
              <Teil>
                <Trennen label="Sellerboard" frage="Sellerboard trennen? Gespeicherte Amazon-Tage bleiben erhalten." url={`${basis}/sellerboard`} onDone={neuLaden} />
              </Teil>
            )}
          </Zeile>

          <Zeile
            {...zeile("klaviyo")}
            detail={klaviyo?.connected && klaviyo.connection?.lastSyncAt ? `zuletzt ${kurzZeit(klaviyo.connection.lastSyncAt)}` : undefined}
          >
            <Teil>
              <KlaviyoVerbinden clientId={clientId} onConnected={neuLaden} />
            </Teil>
            {klaviyo?.connected && (
              <Teil>
                <Trennen label="Klaviyo" frage="Klaviyo trennen? Der Schlüssel wird gelöscht, gespeicherte Reports bleiben erhalten." url={`${basis}/klaviyo`} onDone={neuLaden} />
              </Teil>
            )}
          </Zeile>

          <Zeile
            {...zeile("posthog")}
            detail={
              posthog?.verbunden
                ? [
                    posthog.projektId && `Projekt ${posthog.projektId}`,
                    posthog.region && posthog.region.toUpperCase(),
                    posthog.letzterImport ? `zuletzt importiert ${kurzZeit(posthog.letzterImport)}` : "noch nie importiert",
                  ]
                    .filter(Boolean)
                    .join(", ")
                : undefined
            }
          >
            <Teil>
              <p className="max-w-[75ch] text-[13px] text-slate-500">
                Zovany liest aus PostHog je Anzeige, wie weit die Besucher auf der Seite kommen, und zeigt es im Kampagnen-Board unter Seiten-Funnel. Der Schlüssel braucht nur das Recht query:read.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" variant={posthog?.verbunden ? "outline" : "default"} onClick={() => setPosthogDialog(true)}>
                  {posthog?.verbunden ? "Verbindung ändern" : "PostHog verbinden"}
                </Button>
                {posthog?.verbunden && (
                  <Trennen label="PostHog" frage="PostHog trennen? Der Schlüssel wird gelöscht, importierte Summen bleiben erhalten." url={`${basis}/posthog`} onDone={neuLaden} />
                )}
              </div>
            </Teil>
          </Zeile>

          <Zeile
            {...zeile("slack")}
            detail={
              slack?.verbunden
                ? [
                    slack.morgenbrief && "Morgenbrief",
                    slack.winnerAlarm && "Winner-Alarm",
                    slack.ermuedungAlarm && "Ermüdung",
                    slack.letzteNachricht ? `zuletzt gesendet ${kurzZeit(slack.letzteNachricht)}` : "noch nichts gesendet",
                  ]
                    .filter(Boolean)
                    .join(", ")
                : undefined
            }
          >
            <Teil>
              <SlackVerbinden clientId={clientId} status={slack} onGeaendert={neuLaden} />
            </Teil>
          </Zeile>
        </ul>
      </div>

      {posthogDialog && (
        <PosthogVerbindenDialog
          clientId={clientId}
          kunde={kunde}
          vorher={posthog}
          onSchliessen={() => setPosthogDialog(false)}
          onVerbunden={() => void nachPosthog()}
        />
      )}
    </div>
  );
}
