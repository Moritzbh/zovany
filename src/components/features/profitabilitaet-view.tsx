"use client";

/**
 * PROFITABILITÄT · Darstellung, gemeinsam für Agentur und Portal.
 *
 * Frage der Seite (APP-STRUKTUR-DOKTRIN B1): Welche Kampagne trägt über den Zeitraum, welche zieht runter?
 * Aufbau: Antwort oben (DB2 als große Hauptzahl mit Satz, daneben vier Nebenkennzahlen), Aufschlüsselung Kampagne > Anzeigengruppe > Anzeige
 * mit dem Beitrag zum DB2 auf gemeinsamer Skala,
 * alles Weitere (Bilanz, je Tag, je Woche, Bestellungen, Besucher, Kanäle, Rechenweg) zugeklappt darunter.
 * Alle Zahlen stammen aus den gespeicherten Tagesreports und werden hier nur addiert.
 */

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Abschnitt, Hinweis } from "@/components/app/baukasten";
import { DatenAntwort, type NebenZahl } from "@/components/flaeche/daten-antwort";
import { SeitenKopf } from "@/components/layout/seiten-kopf";
import { cn } from "@/lib/utils";
import { AmpelPunkt } from "./tagesreport/teile";
import type { Profitabilitaet } from "@/types/profitabilitaet";
import { AbgleichDialog } from "./profitabilitaet/abgleich-dialog";
import { Aufklapper, Bestellungen, Besucher, Bilanz, KampagnenWochen, Kanaele, Rechenweg, TageTabelle } from "./profitabilitaet/details";
import { eur, int, num, pct, tagLang, zeitraumText } from "./profitabilitaet/format";
import { KampagnenBaum } from "./profitabilitaet/kampagnen-baum";
import { ZeitraumWahl } from "./profitabilitaet/zeitraum-wahl";

export interface ProfitabilitaetViewProps {
  data: Profitabilitaet | null;
  loading: boolean;
  error: string | null;
  von: string;
  bis: string;
  heute: string;
  onRangeChange: (von: string, bis: string) => void;
  /** Agentur: Lücken nachziehen */
  onLuecken?: () => void;
  lueckenBusy?: boolean;
  /** Nach einem Fehler denselben Zeitraum neu laden */
  onNeuLaden?: () => void;
  /** Seitenkopf mit der Zeitraumwahl rechts. Ohne (Portal) steht die Zeitraumwahl als eigene Zeile oben. */
  kopf?: { titel: string; text: React.ReactNode };
  toolbarLeft?: React.ReactNode;
}

const linkStil = "font-medium text-slate-600 underline underline-offset-4 decoration-slate-300 hover:text-slate-900 hover:decoration-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 rounded-sm";
const textLink = cn("text-[13px]", linkStil);
const textLinkKlein = cn("text-[12px]", linkStil);

export function ProfitabilitaetView(p: ProfitabilitaetViewProps) {
  const { data, loading, error, von, bis, heute, onRangeChange } = p;
  const [zeigeAbgleich, setZeigeAbgleich] = useState(false);

  const zeitraum = <ZeitraumWahl von={von} bis={bis} heute={heute} ersterTag={data?.ersterTag ?? null} onRangeChange={onRangeChange} />;
  const s = data?.summe;
  const leer = !!s && s.tageMitReport === 0;

  return (
    <div>
      {p.kopf ? (
        <SeitenKopf
          titel={p.kopf.titel}
          text={
            <>
              {p.kopf.text} <span className="whitespace-nowrap text-slate-700">{zeitraumText(von, bis)}</span>
            </>
          }
          aktionen={zeitraum}
        />
      ) : (
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            {p.toolbarLeft}
            <p className="text-[14px] text-slate-700">{zeitraumText(von, bis)}</p>
          </div>
          {zeitraum}
        </div>
      )}

      {error && (
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <Hinweis ton="fehler">{error}.</Hinweis>
          {p.onNeuLaden && (
            <button type="button" className={textLink} onClick={p.onNeuLaden}>
              Neu laden
            </button>
          )}
        </div>
      )}

      {loading && !data && (
        <div className="flex items-center gap-2 py-16 text-[14px] text-slate-500" role="status">
          <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> Lade Zeitraum …
        </div>
      )}

      {data && s && (
        <div className={cn("space-y-10 transition-opacity", loading && "opacity-60")} aria-busy={loading}>
          {/* Antwort */}
          <div className="space-y-4">
            {leer ? (
              <div className="py-8">
                <p className="text-[15px] font-medium text-slate-900">Für diesen Zeitraum liegt kein Tagesreport vor.</p>
                <p className="mt-1 text-[13px] text-slate-500">
                  {p.onLuecken ? "Zieh die fehlenden Tage nach oder wähle einen anderen Zeitraum." : "Wähle einen anderen Zeitraum."}
                </p>
              </div>
            ) : (
              <Antwort data={data} gedimmt={loading} onAbgleich={() => setZeigeAbgleich(true)} />
            )}
            <Hinweise data={data} onLuecken={p.onLuecken} lueckenBusy={p.lueckenBusy} />
          </div>

          {!leer && (
            <>
              <KampagnenBaum data={data} />

              <Abschnitt titel="Weitere Zahlen zum Zeitraum" text="Zugeklappt, damit oben die Antwort steht. Ein Klick öffnet den Bereich.">
                <div className="border-t border-slate-100">
                  {data.wochen.length > 1 && data.kampagnenWochen.length > 0 && (
                    <Aufklapper titel="Kampagnen je Woche" kurz={`DB2 je Kampagne über ${data.wochen.length} Kalenderwochen`}>
                      <KampagnenWochen data={data} />
                    </Aufklapper>
                  )}
                  <Aufklapper titel="Bilanz" kurz={`vom Bestellwert ${eur(s.metaBestellwert)} bis zum DB2 ${eur(s.db2Meta)}`}>
                    <Bilanz data={data} />
                  </Aufklapper>
                  <Aufklapper titel="Je Tag" kurz={`${s.tageMitReport} von ${s.tage} Tagen mit Report${data.wochen.length > 1 ? ", Summe je Kalenderwoche" : ""}`}>
                    <TageTabelle data={data} />
                  </Aufklapper>
                  <Aufklapper titel="Bestellungen über Meta" kurz={`${int(data.bestellungen.length)} Bestellungen, der Beleg hinter jedem Kauf`}>
                    <Bestellungen data={data} onAbgleich={() => setZeigeAbgleich(true)} />
                  </Aufklapper>
                  <Aufklapper titel="Verhalten der Meta-Besucher" kurz={`vom Klick bis zum Kauf, Kaufrate je Seitenaufruf ${pct(data.funnel.kaufRateLpv)}`}>
                    <Besucher data={data} />
                  </Aufklapper>
                  <Aufklapper titel="Bestellwert je Kanal" kurz={`AOV über Meta ${eur(s.aovMeta)}`}>
                    <Kanaele data={data} />
                  </Aufklapper>
                  <Aufklapper titel="So wird gerechnet" kurz="Quelle, Zählregel, Kostenmodell">
                    <Rechenweg data={data} />
                  </Aufklapper>
                </div>
              </Abschnitt>
            </>
          )}

          <AbgleichDialog open={zeigeAbgleich} onOpenChange={setZeigeAbgleich} data={data} />
        </div>
      )}
    </div>
  );
}

/**
 * Antwort oben: DB2 als große Hauptzahl mit Wertung und einem Satz, welche Kampagne trägt und welche kostet.
 * Daneben Spend, Umsatz, ROAS und Käufe (mit dem Weg zum Abgleich, wenn Meta anders zählt).
 */
function Antwort({ data, gedimmt, onAbgleich }: { data: Profitabilitaet; gedimmt: boolean; onAbgleich: () => void }) {
  const s = data.summe;
  const bewertbar = s.nMeta > 0 && s.spend > 0;
  const a = data.abgleich;
  const n = s.tageMitReport;
  // Einordnung nur über Kampagnen mit Spend, wie in der Tabelle darunter
  const mitSpend = data.baum.filter((e) => e.ebene === "kampagne" && e.spend >= 0.5);
  const plus = mitSpend.filter((e) => e.db2 >= 0).sort((x, y) => y.db2 - x.db2);
  const minus = mitSpend.filter((e) => e.db2 < 0).sort((x, y) => x.db2 - y.db2);
  const verdient = plus.reduce((q, e) => q + e.db2, 0);
  const best = plus[0];
  const worst = minus[0];

  const neben: NebenZahl[] = [
    { label: "Meta-Spend", wert: eur(s.spend), zusatz: `Ø ${eur(n ? s.spend / n : null)} je Tag` },
    { label: "Umsatz nach Erstattung", wert: eur(s.metaUmsatz), zusatz: `AOV ${eur(s.aovMeta)}` },
    { label: "ROAS", wert: num(s.roasEcht), zusatz: data.breakEvenRoas !== null ? `Break-even ${num(data.breakEvenRoas)}` : "Umsatz je Euro Spend" },
    {
      label: "Käufe über Meta",
      wert: int(s.nMeta),
      zusatz: (
        <>
          CPA {eur(s.cpa)}
          {a.metaMeldet !== a.gezaehlt && (
            <>
              <br />
              <button type="button" onClick={onAbgleich} className={textLinkKlein}>
                Meta meldet {int(a.metaMeldet)}, warum?
              </button>
            </>
          )}
        </>
      ),
    },
  ];

  return (
    <DatenAntwort
      ariaLabel="Ergebnis des Zeitraums"
      gedimmt={gedimmt}
      label={`DB2 nach Werbekosten, ${n} ${n === 1 ? "Tag" : "Tage"}`}
      wert={eur(s.db2Meta)}
      ton={bewertbar ? (s.db2Meta >= 0 ? "gut" : "schlecht") : "neutral"}
      satz={
        <>
          Marge <span className="tabular-nums">{pct(s.db2Marge)}</span>, Ampel <AmpelPunkt ampel={s.ampel} className="align-[-1px] text-[13px]" />.{" "}
          {best && (
            <>
              {best.name} bringt <span className="tabular-nums">{eur(best.db2)}</span>
              {verdient > 0 && plus.length > 1 && <>, das sind {Math.round((best.db2 / verdient) * 100)} % von allem, was verdient wurde</>}.{" "}
            </>
          )}
          {worst ? (
            <>
              {worst.name} kostet <span className="tabular-nums">{eur(-worst.db2)}</span>.
            </>
          ) : mitSpend.length > 0 ? (
            "Keine Kampagne im Minus."
          ) : null}
        </>
      }
      neben={neben}
    />
  );
}

/** Herkunft der Zahlen einmal, dazu fehlende Tage, nachgezogene Tage und der laufende Tag. */
function Hinweise({ data, onLuecken, lueckenBusy }: { data: Profitabilitaet; onLuecken?: () => void; lueckenBusy?: boolean }) {
  const s = data.summe;
  return (
    <div className="space-y-1.5">
      <Hinweis>
        Quelle: gespeicherte Tagesreports, {s.tageMitReport} von {s.tage} Tagen. Spend von Meta, Käufe sind Shopify-Bestellungen (jede genau einmal, Zuordnung über Venon, letzter bezahlter Klick, 7
        Tage). DB2 ist der Umsatz nach Erstattung, Warenkosten, Versand, Gebühren und Meta-Spend.
      </Hinweis>
      {data.fehlend.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Hinweis ton="warnung">
            {data.fehlend.length} {data.fehlend.length > 1 ? "Tage" : "Tag"} ohne Report ({data.fehlend.slice(0, 6).map(tagLang).join(", ")}
            {data.fehlend.length > 6 ? " und weitere" : ""}). Sie fehlen in allen Summen.
          </Hinweis>
          {onLuecken && (
            <button type="button" className={cn(textLinkKlein, "inline-flex items-center gap-1.5 disabled:opacity-50")} onClick={onLuecken} disabled={lueckenBusy}>
              {lueckenBusy && <Loader2 aria-hidden className="h-3 w-3 animate-spin" />}
              Lücken nachziehen (bis zu 10 Tage)
            </button>
          )}
        </div>
      )}
      {data.nachgezogen.length > 0 && <Hinweis>Nachgezogen und gespeichert: {data.nachgezogen.map(tagLang).join(", ")}.</Hinweis>}
      {s.tageIntraday > 0 && <Hinweis>Der laufende Tag ist enthalten und noch unvollständig. Für eine abgeschlossene Bilanz bis gestern rechnen.</Hinweis>}
    </div>
  );
}
