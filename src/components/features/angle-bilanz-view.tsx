"use client";

/**
 * ANGLE-BILANZ · Darstellung.
 *
 * Frage der Seite: Welcher Angle bringt über 30, 60 und 90 Tage Gewinn je Neukunde?
 * Aufbau nach APP-STRUKTUR-DOKTRIN Teil B:
 *   1. Antwort: Gewinn je Neukunde im längsten reifen Fenster (Hauptzahl), Neukunden, Werbung, Wiederkauf, bester Angle.
 *   2. Aufschlüsselung: je Angle, aufklappbar auf die Anzeigen. Wertungsfarbe nur am Gewinn je Neukunde. Dazu die
 *      Reifekurve: je Zeile Erstkauf, 30, 60 und 90 Tage als Punkte auf einer gemeinsamen Skala mit der Null als Linie.
 *   3. Detail auf Anforderung: Kosten-Check (mit „In Venon übernehmen“) und Erstkäufe ohne eindeutige Anzeige.
 * Unreife oder fehlende Fenster stehen als Text, nie als hochgerechnete Zahl.
 * Schreiben kann die Seite nur eins: Einkaufspreise in Venon übernehmen, nach Bestätigung in der Seite.
 */

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Abschnitt, Hinweis, Kennzahlen, tabelle, type Kennzahl } from "@/components/app/baukasten";
import { VenonKostenSchluessel } from "@/components/features/venon-kosten-schluessel";
import { Aufklapper, ErsterSchritt, FehlerZeile, LadeZeile } from "@/components/features/werkzeuge/zustaende";
import { LEER, TON_TEXT, geldFormat, int, pct, tag, tonVon, type Geld } from "@/components/features/werkzeuge/format";
import type { AngleBilanz, BilanzFenster, BilanzZeile } from "@/types/angle-bilanz";
import type { KostenBefund, KostenCheck, KostenUebernahme } from "@/types/kosten-check";

/** Zahlenzelle, die nicht umbricht */
const ZAHL = `${tabelle.tdZahl} whitespace-nowrap`;

export interface AngleBilanzViewProps {
  clientId: string;
  /** Meta verbunden und Werbekonto gewählt (aus der aktiven Brand), für den ersten Schritt */
  metaAktiv?: boolean;
  bilanz: AngleBilanz | null;
  bilanzLaedt: boolean;
  bilanzFehler: string | null;
  onBilanzNeu?: () => void;
  check: KostenCheck | null;
  checkLaedt: boolean;
  checkFehler: string | null;
  onCheckNeu: () => void;
}

/** Längstes Fenster, das reif ist und reife Kunden hat */
function laengstesReif(z: BilanzZeile): BilanzFenster | null {
  return [...z.fenster].reverse().find((f) => f.status === "reif" && f.reifeKunden > 0) ?? null;
}

export function AngleBilanzView(p: AngleBilanzViewProps) {
  const [kostenOffen, setKostenOffen] = useState(false);
  const b = p.bilanz;
  const leer = !!b && b.gesamt.neukunden === 0 && b.gesamt.spend < 0.5;

  return (
    <div className="space-y-10">
      {p.bilanzFehler && <FehlerZeile text={p.bilanzFehler} onNeu={p.onBilanzNeu} />}
      {p.bilanzLaedt && !b && <LadeZeile text="Rechne Erstkäufe und Folgekäufe aus den Tagesreports und Shopify …" />}

      {b && leer && <ErsterSchrittBilanz bilanz={b} metaAktiv={p.metaAktiv} />}

      {b && !leer && (
        <div className={cn("space-y-10 transition-opacity motion-reduce:transition-none", p.bilanzLaedt && "opacity-60")}>
          <Antwort bilanz={b} check={p.check} onKostenZeigen={() => setKostenOffen(true)} />
          <AngleTabelle bilanz={b} />
        </div>
      )}

      {(b || p.check || p.checkFehler || p.checkLaedt) && (
        <div>
          <Aufklapper
            id="kosten-check"
            titel="Kosten-Check"
            zusatz={kostenZusatz(p.check, p.checkLaedt)}
            offen={kostenOffen}
            onOffen={setKostenOffen}
          >
            <KostenCheckInhalt clientId={p.clientId} check={p.check} laedt={p.checkLaedt} fehler={p.checkFehler} onNeu={p.onCheckNeu} />
          </Aufklapper>
          {b && !leer && <ZuordnungDetail bilanz={b} />}
        </div>
      )}
    </div>
  );
}

function kostenZusatz(check: KostenCheck | null, laedt: boolean): string {
  if (laedt && !check) return "prüft …";
  if (!check) return "";
  const n = check.befunde.filter((b) => b.schwere !== "info").length;
  return n === 0 ? "keine Kostenlücke" : `${n} ${n === 1 ? "Befund" : "Befunde"}`;
}

// ── Erster Schritt ───────────────────────────────────────────────────────────

function ErsterSchrittBilanz({ bilanz, metaAktiv }: { bilanz: AngleBilanz; metaAktiv?: boolean }) {
  const d = bilanz.datenlage;
  const verbindungFehlt = metaAktiv === false || !d.shopifyVerbunden;
  return (
    <ErsterSchritt
      titel="Noch keine Erstkäufe im Zeitraum"
      text={
        <>
          Die Angle-Bilanz zeigt, welcher Angle Neukunden holt, die sich nach 30, 60 und 90 Tagen rechnen. Sie liest Werbung und Erstkäufe je Anzeige aus dem
          Tagesreport und die Folgekäufe desselben Kunden aus Shopify. Erste Zahlen stehen am Tag nach dem ersten Tagesreport, der Gewinn nach 30 Tagen einen Monat später.
        </>
      }
      voraussetzungen={[
        { text: "Meta verbunden und Werbekonto gewählt", erfuellt: metaAktiv, href: "/brand#verbindungen", linkText: "Verbinden" },
        { text: "Shopify verbunden, damit Folgekäufe zählen", erfuellt: d.shopifyVerbunden, href: "/brand#verbindungen", linkText: "Verbinden" },
        { text: d.reportsVon ? `Tagesreport läuft seit ${tag(d.reportsVon)}` : "Tagesreport läuft (einmal täglich, erster Report am Morgen nach dem Verbinden)", erfuellt: !!d.reportsVon, href: "/tagesreport", linkText: "Tagesreport öffnen" },
      ]}
      aktion={
        <Link href={verbindungFehlt ? "/brand#verbindungen" : "/tagesreport"} className={buttonVariants({ size: "sm" })}>
          {verbindungFehlt ? "Verbindungen öffnen" : "Zum Tagesreport"}
        </Link>
      }
    />
  );
}

// ── Antwort oben ─────────────────────────────────────────────────────────────

function Antwort({ bilanz, check, onKostenZeigen }: { bilanz: AngleBilanz; check: KostenCheck | null; onKostenZeigen: () => void }) {
  const eur = useMemo(() => geldFormat(bilanz.datenlage.waehrung), [bilanz.datenlage.waehrung]);
  const g = bilanz.gesamt;
  const f = laengstesReif(g);
  const d = bilanz.datenlage;

  // bester Angle im selben Fenster, nur echte Angles mit reifen Kunden
  const bester = useMemo(() => {
    if (!f) return null;
    let top: { name: string; wert: number; kunden: number } | null = null;
    for (const a of bilanz.angles) {
      if (a.art !== "angle") continue;
      const af = a.fenster.find((x) => x.tage === f.tage);
      if (!af || af.status !== "reif" || af.reifeKunden === 0 || af.gewinnJeNeukunde === null) continue;
      if (!top || af.gewinnJeNeukunde > top.wert) top = { name: a.name, wert: af.gewinnJeNeukunde, kunden: af.reifeKunden };
    }
    return top;
  }, [bilanz.angles, f]);

  const werte: Kennzahl[] = [
    f
      ? { label: `Gewinn je Neukunde, ${f.tage} Tage`, wert: eur(f.gewinnJeNeukunde), zusatz: `${int(f.reifeKunden)} Kunden, deren Fenster abgelaufen ist`, ton: tonVon(f.gewinnJeNeukunde), haupt: true }
      : { label: "Gewinn je Neukunde", wert: "noch offen", zusatz: "erstes Fenster endet 30 Tage nach dem ersten Kauf", haupt: true },
    { label: "Neukunden über Meta", wert: int(g.neukunden), zusatz: `Kosten je Neukunde ${eur(g.cac)}` },
    { label: "Werbung", wert: eur(g.spend), zusatz: `${tag(bilanz.von)} bis ${tag(bilanz.bis)}` },
    { label: "Wiederkauf", wert: f ? pct(f.wiederkaufrate) : LEER, zusatz: f ? `mindestens ein Folgekauf in ${f.tage} Tagen` : "noch kein Fenster reif" },
    { label: "Bester Angle", wert: bester ? eur(bester.wert) : LEER, zusatz: bester ? `${bester.name}, ${int(bester.kunden)} Kunden` : "braucht ein reifes Fenster" },
  ];

  const wichtig = check?.befunde.filter((x) => x.schwere !== "info") ?? [];
  const wirkung = check?.summeWirkung30 ?? null;
  const warnungen = [...d.hinweise, ...bilanz.warnungen];

  return (
    <div className="space-y-5">
      <Hinweis>
        Erstkäufe über Meta vom {tag(bilanz.von)} bis {tag(bilanz.bis)} aus dem Tagesreport
        {d.quelleKunden === "shopify" ? `, Folgekäufe desselben Kunden aus Shopify (Stand ${tag(d.shopifyBis)})` : ", ohne Folgekäufe (Shopify fehlt)"}. Gewinn heißt DB1 aus Erst- und
        Folgekäufen minus Werbung. Fenster, die noch nicht abgelaufen sind, werden nicht hochgerechnet.
      </Hinweis>
      <div className="@container"><Kennzahlen werte={werte} className={werte.length === 4 ? "@3xl:grid-cols-4" : undefined} /></div>
      {(wichtig.length > 0 || warnungen.length > 0) && (
        <div className="space-y-1">
          {wichtig.length > 0 && (
            <Hinweis ton="warnung">
              Kosten-Check: {wichtig.length} {wichtig.length === 1 ? "Befund" : "Befunde"}
              {wirkung !== null && wirkung !== 0 ? `, der Gewinn der letzten 30 Tage liegt soweit rechenbar um ${geldFormat(check?.waehrung)(Math.abs(wirkung))} zu ${wirkung > 0 ? "hoch" : "niedrig"}` : ""}. Die Zahlen hier stehen auf
              diesen Kosten.{" "}
              <a
                href="#kosten-check"
                onClick={onKostenZeigen}
                className="font-medium underline underline-offset-4 hover:text-amber-950"
              >
                Befunde ansehen
              </a>
            </Hinweis>
          )}
          {warnungen.map((w, i) => (
            <Hinweis key={i} ton="warnung">
              {w}
            </Hinweis>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Aufschlüsselung je Angle ─────────────────────────────────────────────────

function AngleTabelle({ bilanz }: { bilanz: AngleBilanz }) {
  const eur = useMemo(() => geldFormat(bilanz.datenlage.waehrung), [bilanz.datenlage.waehrung]);
  const [offen, setOffen] = useState<Set<string>>(new Set());
  const umschalten = (k: string) =>
    setOffen((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  const fenster = bilanz.gesamt.fenster;
  const skala = useMemo(() => {
    const zeilen = [...bilanz.angles, ...bilanz.angles.filter((a) => offen.has(a.schluessel)).flatMap((a) => a.kinder ?? []), ...(bilanz.ohneAnzeige ? [bilanz.ohneAnzeige] : []), bilanz.gesamt];
    return reifeSkala(zeilen);
  }, [bilanz, offen]);

  return (
    <Abschnitt
      titel="Je Angle"
      text="Gewinn je Neukunde 30, 60 und 90 Tage nach dem ersten Kauf, darunter die reifen Kunden. Die Reifekurve zeigt denselben Weg für alle Angles auf einer Skala. Klick auf einen Angle zeigt seine Anzeigen."
    >
      <div className="@container">
        <div className={tabelle.huelle}>
          <table className={tabelle.tabelle}>
            <thead>
              <tr className={tabelle.kopf}>
                <th className={tabelle.th}>Angle</th>
                <th className={cn(tabelle.thZahl, "hidden @xl:table-cell")}>Werbung</th>
                <th className={cn(tabelle.thZahl, "hidden @lg:table-cell")}>Neukunden</th>
                <th className={cn(tabelle.thZahl, "hidden @3xl:table-cell")} title="DB1 der Erstkäufe minus Werbung">
                  Erstkauf nach Werbung
                </th>
                <th className={cn(tabelle.th, "hidden w-[13.5rem] pb-0.5 align-bottom @2xl:table-cell")}>
                  <span className="sr-only">Reifekurve: Gewinn je Neukunde vom Erstkauf bis 90 Tage</span>
                  <ReifeAchse skala={skala} eur={eur} />
                </th>
                {fenster.map((f) => (
                  <th key={f.tage} className={cn(tabelle.thZahl, "whitespace-nowrap", f.tage === 90 && "hidden @md:table-cell")} title={`Gewinn je Neukunde ${f.tage} Tage nach dem ersten Kauf`}>
                    {f.tage} Tage
                  </th>
                ))}
                <th className={cn(tabelle.thZahl, "hidden @3xl:table-cell")} title="Anteil der Neukunden mit mindestens einem echten Folgekauf, im längsten reifen Fenster">
                  Wiederkauf
                </th>
              </tr>
            </thead>
            <tbody>
              {bilanz.angles.map((a) => (
                <BilanzZeilen key={a.schluessel} z={a} eur={eur} skala={skala} offen={offen.has(a.schluessel)} onUmschalten={() => umschalten(a.schluessel)} />
              ))}
            </tbody>
            <tfoot>
              {bilanz.ohneAnzeige && <BilanzZeilen z={bilanz.ohneAnzeige} eur={eur} skala={skala} gedaempft />}
              <BilanzZeilen z={bilanz.gesamt} eur={eur} skala={skala} summe />
            </tfoot>
          </table>
        </div>
      </div>
      <ReifeLegende />
    </Abschnitt>
  );
}

function FensterZelle({ f, eur }: { f: BilanzFenster; eur: Geld }) {
  if (f.status !== "reif" || f.reifeKunden === 0) {
    return <td className={cn(ZAHL, "text-[12px] text-slate-400", f.tage === 90 && "hidden @md:table-cell")}>{f.status === "keine_daten" ? "keine Daten" : "noch offen"}</td>;
  }
  return (
    <td
      className={cn(ZAHL, f.tage === 90 && "hidden @md:table-cell")}
      title={f.gewinn !== null ? `Summe ${eur(f.gewinn)}: DB1 Erstkauf ${eur(f.db1Erstkauf)} plus Folgekäufe ${eur(f.folgeDb)} (${int(f.folgekaeufe)}) minus Werbung ${eur(f.spend)}` : undefined}
    >
      <span className={cn("font-medium", TON_TEXT[tonVon(f.gewinnJeNeukunde)])}>{eur(f.gewinnJeNeukunde)}</span>
      <span className={tabelle.neben}>{int(f.reifeKunden)} Kunden</span>
    </td>
  );
}

function BilanzZeilen({
  z,
  eur,
  skala,
  offen,
  onUmschalten,
  gedaempft,
  summe,
  tiefe = 0,
}: {
  z: BilanzZeile;
  eur: Geld;
  skala: ReifeSkala;
  offen?: boolean;
  onUmschalten?: () => void;
  gedaempft?: boolean;
  summe?: boolean;
  tiefe?: number;
}) {
  const kinder = z.kinder ?? [];
  const laengstes = [...z.fenster].reverse().find((f) => f.status === "reif" && f.verfolgt > 0);
  const unter =
    z.art === "anzeige"
      ? [z.kampagne, z.adset].filter(Boolean).join(", ")
      : kinder.length > 0
        ? `${kinder.length} ${kinder.length === 1 ? "Anzeige" : "Anzeigen"}`
        : z.art === "ohne_anzeige"
          ? "Name im Report fehlt oder ist mehrdeutig"
          : null;
  const ohneSpend = z.art === "ohne_anzeige";

  return (
    <>
      <tr className={cn(tabelle.zeile, summe && cn(tabelle.summe, "border-t border-slate-200"), gedaempft && "text-slate-400", tiefe > 0 && "bg-slate-50/60")}>
        <td className={cn(tabelle.td, "min-w-[10rem]", summe && "text-slate-900")}>
          <div style={{ paddingLeft: `${tiefe * 1.25}rem` }}>
            {kinder.length > 0 && onUmschalten ? (
              <button
                type="button"
                onClick={onUmschalten}
                aria-expanded={!!offen}
                className="-ml-1 flex items-start gap-1 rounded-sm px-1 text-left font-medium text-slate-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
              >
                <ChevronRight aria-hidden className={cn("mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform motion-reduce:transition-none", offen && "rotate-90")} />
                <span className="break-words">{z.name}</span>
              </button>
            ) : (
              <span className={cn("block break-words", tiefe === 0 && !summe && "pl-4", z.art !== "anzeige" && !summe && "font-medium text-slate-900")}>{summe ? "Alle Angles" : z.name}</span>
            )}
            {unter && <span className={cn(tabelle.neben, "pl-4")}>{unter}</span>}
            {/* schmal: die Kurve steht unter dem Namen statt in eigener Spalte */}
            <span className="mt-1 block max-w-[13rem] pl-4 @2xl:hidden">
              <ReifeKurve z={z} skala={skala} eur={eur} />
            </span>
          </div>
        </td>
        <td className={cn(ZAHL, "hidden @xl:table-cell")}>
          {ohneSpend ? LEER : eur(z.spend)}
          {!ohneSpend && z.cac !== null && <span className={tabelle.neben}>{eur(z.cac)} je Neukunde</span>}
        </td>
        <td className={cn(ZAHL, "hidden @lg:table-cell")}>
          {int(z.neukunden)}
          {z.bestandskunden > 0 && (
            <span className={tabelle.neben} title="Bestellungen von Bestandskunden über diese Anzeige, zählen nicht als Ertrag der Anzeige">
              +{int(z.bestandskunden)} Bestand
            </span>
          )}
        </td>
        <td className={cn(ZAHL, "hidden @3xl:table-cell")}>{ohneSpend ? LEER : eur(z.db2Erstkauf)}</td>
        <td className={cn(tabelle.td, "hidden py-1.5 @2xl:table-cell")}>
          <ReifeKurve z={z} skala={skala} eur={eur} />
        </td>
        {z.fenster.map((f) => (
          <FensterZelle key={f.tage} f={f} eur={eur} />
        ))}
        <td className={cn(ZAHL, "hidden @3xl:table-cell")}>
          {laengstes ? (
            <>
              {pct(laengstes.wiederkaufrate)}
              <span className={tabelle.neben}>{laengstes.tage} Tage</span>
            </>
          ) : (
            LEER
          )}
        </td>
      </tr>
      {offen && kinder.map((k) => <BilanzZeilen key={k.schluessel} z={k} eur={eur} skala={skala} tiefe={tiefe + 1} />)}
    </>
  );
}

// ── Reifekurve: Erstkauf, 30, 60, 90 Tage auf einer gemeinsamen Skala ─────────

interface ReifeSkala {
  lo: number;
  hi: number;
  x: (w: number) => number;
}

const KURVE_B = 200;
const KURVE_H = 28;
/** Höhe je Stufe: Erstkauf unten, jedes reifere Fenster eine Stufe höher, damit sich der Weg lesen lässt */
const STUFE_Y = [22, 16.5, 11, 5.5];

/** Erstkauf je Neukunde: DB1 der Erstkäufe minus Werbung, geteilt durch die Neukunden. Ohne Werbung (Zeile ohne Anzeige) keiner. */
function erstkaufJeNeukunde(z: BilanzZeile): number | null {
  if (z.art === "ohne_anzeige" || z.neukunden === 0) return null;
  return z.db2Erstkauf / z.neukunden;
}

function reifeSkala(zeilen: BilanzZeile[]): ReifeSkala {
  const werte: number[] = [];
  for (const z of zeilen) {
    const e = erstkaufJeNeukunde(z);
    if (e !== null) werte.push(e);
    for (const f of z.fenster) if (f.status === "reif" && f.reifeKunden > 0 && f.gewinnJeNeukunde !== null) werte.push(f.gewinnJeNeukunde);
  }
  let lo = Math.min(0, ...werte);
  let hi = Math.max(0, ...werte);
  const rand = (hi - lo) * 0.06 || 1;
  lo -= rand;
  hi += rand;
  return { lo, hi, x: (w) => 8 + ((w - lo) / (hi - lo)) * (KURVE_B - 16) };
}

function ReifeAchse({ skala, eur }: { skala: ReifeSkala; eur: Geld }) {
  // Achse ohne Cent, die Werte selbst stehen genau in den Spalten daneben
  const rund = (w: number) => eur(Math.round(w)).replace(/,00(?=\s|$)/, "");
  return (
    <svg viewBox={`0 0 ${KURVE_B} 24`} className="block h-6 w-[200px]" aria-hidden>
      <text x={skala.x(skala.lo * 0.94)} y="10" fontSize="9.5" textAnchor="start" fill="var(--color-slate-500)" className="zahl">
        {rund(skala.lo * 0.94)}
      </text>
      <text x={skala.x(0)} y="10" fontSize="9.5" textAnchor="middle" fill="var(--color-slate-500)" className="zahl">
        0
      </text>
      <text x={skala.x(skala.hi * 0.94)} y="10" fontSize="9.5" textAnchor="end" fill="var(--color-slate-500)" className="zahl">
        {rund(skala.hi * 0.94)}
      </text>
      <line x1={skala.x(0)} x2={skala.x(0)} y1="14" y2="24" stroke="var(--color-slate-300)" />
      <line x1="8" x2={KURVE_B - 8} y1="23.5" y2="23.5" stroke="var(--color-slate-200)" />
    </svg>
  );
}

function ReifeKurve({ z, skala, eur }: { z: BilanzZeile; skala: ReifeSkala; eur: Geld }) {
  if (z.neukunden === 0) return null;
  const erst = erstkaufJeNeukunde(z);
  const punkte = [
    erst !== null ? { wert: erst, y: STUFE_Y[0], label: "Erstkauf" } : null,
    ...z.fenster.map((f, i) => (f.status === "reif" && f.reifeKunden > 0 && f.gewinnJeNeukunde !== null ? { wert: f.gewinnJeNeukunde, y: STUFE_Y[i + 1], label: `${f.tage} Tage` } : null)),
  ].filter((p): p is { wert: number; y: number; label: string } => p !== null);
  if (!punkte.length) return null;
  const letzter = punkte[punkte.length - 1];
  const nochOffen = z.fenster.some((f) => f.status !== "reif" || f.reifeKunden === 0);
  const text = punkte.map((p) => `${p.label} ${eur(p.wert)}`).join(", ");
  return (
    <svg viewBox={`0 0 ${KURVE_B} ${KURVE_H}`} className="block h-7 w-full max-w-[200px]" role="img" aria-label={`Reifekurve je Neukunde: ${text}${nochOffen ? ", weitere Fenster noch offen" : ""}`}>
      <title>{`${text} je Neukunde${nochOffen ? ". Weitere Fenster noch offen, nicht hochgerechnet." : ""}`}</title>
      <line x1={skala.x(0)} x2={skala.x(0)} y1="0" y2={KURVE_H} stroke="var(--color-slate-300)" strokeDasharray="2 2" />
      {punkte.length > 1 && (
        <polyline points={punkte.map((p) => `${skala.x(p.wert).toFixed(1)},${p.y}`).join(" ")} fill="none" stroke="var(--color-slate-400)" strokeWidth="1.3" />
      )}
      {punkte.map((p, i) =>
        i === 0 && p.label === "Erstkauf" ? (
          <circle key={p.label} cx={skala.x(p.wert)} cy={p.y} r="3" fill="var(--background)" stroke="var(--color-slate-500)" strokeWidth="1.3" />
        ) : (
          <circle
            key={p.label}
            cx={skala.x(p.wert)}
            cy={p.y}
            r={p === letzter ? 3.8 : 2.5}
            fill={p === letzter ? (p.wert >= 0 ? "var(--color-emerald-600)" : "var(--color-red-600)") : "var(--color-slate-600)"}
          />
        ),
      )}
      {nochOffen && <circle cx={Math.min(KURVE_B - 3, skala.x(letzter.wert) + 9)} cy={Math.max(3, letzter.y - 5)} r="2.4" fill="none" stroke="var(--color-slate-400)" strokeDasharray="1.5 1.5" />}
    </svg>
  );
}

function ReifeLegende() {
  const eintrag = "inline-flex items-center gap-1.5";
  return (
    <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[12px] text-slate-500">
      <span className={eintrag}>
        <svg viewBox="0 0 14 14" className="h-3.5 w-3.5" aria-hidden>
          <circle cx="7" cy="7" r="3.5" fill="none" stroke="var(--color-slate-500)" strokeWidth="1.3" />
        </svg>
        Erstkauf nach Werbung
      </span>
      <span className={eintrag}>
        <svg viewBox="0 0 14 14" className="h-3.5 w-3.5" aria-hidden>
          <circle cx="7" cy="7" r="2.6" fill="var(--color-slate-600)" />
        </svg>
        30 und 60 Tage
      </span>
      <span className={eintrag}>
        <svg viewBox="0 0 14 14" className="h-3.5 w-3.5" aria-hidden>
          <circle cx="7" cy="7" r="3.8" fill="var(--color-emerald-600)" />
        </svg>
        längstes reifes Fenster, rot unter null
      </span>
      <span className={eintrag}>
        <svg viewBox="0 0 14 14" className="h-3.5 w-3.5" aria-hidden>
          <circle cx="7" cy="7" r="3" fill="none" stroke="var(--color-slate-400)" strokeDasharray="1.5 1.5" />
        </svg>
        Fenster noch offen, nicht hochgerechnet
      </span>
    </div>
  );
}

// ── Detail: Erstkäufe ohne eindeutige Anzeige ────────────────────────────────

function ZuordnungDetail({ bilanz }: { bilanz: AngleBilanz }) {
  const z = bilanz.zuordnung;
  if (z.mehrdeutig.length === 0 && z.ohneAnzeige.length === 0) return null;
  return (
    <Aufklapper titel="Erstkäufe ohne eindeutige Anzeige" zusatz={`${int(z.erstkaeufe - z.zugeordnet)} von ${int(z.erstkaeufe)}`}>
      <ul className="space-y-1.5 text-[13px] text-slate-600">
        {z.mehrdeutig.map((m) => (
          <li key={`m-${m.name}`} className="break-words">
            „{m.name}“ gehört zu {m.adIds.length} Anzeigen ({m.adIds.join(", ")}), nicht geraten: {m.bestellungen.join(", ")}
          </li>
        ))}
        {z.ohneAnzeige.map((m) => (
          <li key={`o-${m.name}`} className="break-words">
            „{m.name}“: {m.bestellungen.join(", ")}
          </li>
        ))}
      </ul>
    </Aufklapper>
  );
}

// ── Detail: Kosten-Check ─────────────────────────────────────────────────────

const SCHWERE: Record<KostenBefund["schwere"], { label: string; text: string }> = {
  hoch: { label: "hoch", text: "text-red-700" },
  mittel: { label: "mittel", text: "text-amber-700" },
  info: { label: "Hinweis", text: "text-slate-500" },
};

function KostenCheckInhalt({ clientId, check, laedt, fehler, onNeu }: { clientId: string; check: KostenCheck | null; laedt: boolean; fehler: string | null; onNeu: () => void }) {
  const eur = useMemo(() => geldFormat(check?.waehrung), [check?.waehrung]);
  const [auswahl, setAuswahl] = useState<Set<string>>(new Set());
  const [bestaetigen, setBestaetigen] = useState(false);
  const [schreibt, setSchreibt] = useState(false);
  const [ergebnis, setErgebnis] = useState<KostenUebernahme | null>(null);

  const befunde = check?.befunde ?? [];
  const wichtig = befunde.filter((b) => b.schwere !== "info");
  const hinweise = befunde.filter((b) => b.schwere === "info");
  const uebernehmbar = befunde.filter((b) => b.uebernehmbar && b.ziel);
  const gewaehlt = uebernehmbar.filter((b) => auswahl.has(b.id));

  function umschalten(id: string) {
    setAuswahl((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
    setBestaetigen(false);
  }

  async function uebernehmen() {
    setSchreibt(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/kosten-check/uebernehmen`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ befunde: gewaehlt.map((b) => b.id) }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || "Übernehmen fehlgeschlagen");
        return;
      }
      const u = d as KostenUebernahme;
      setErgebnis(u);
      setAuswahl(new Set());
      setBestaetigen(false);
      if (u.bestaetigt === u.ergebnisse.length) toast.success(`${u.bestaetigt} Einkaufspreise in Venon übernommen und bestätigt`);
      else toast.error(`${u.bestaetigt} von ${u.ergebnisse.length} bestätigt, Details im Kosten-Check`);
      onNeu();
    } finally {
      setSchreibt(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-[62ch] text-[13px] text-slate-600">
          Stimmen die Kosten, mit denen {check?.quelle === "kostenmodell" ? "der Tagesreport" : "Venon und der Tagesreport"} den Gewinn rechnen? Geprüft werden Einkaufspreise,
          Zahlungsgebühren und Versand der letzten 30 Tage.
        </p>
        <Button variant="ghost" size="sm" onClick={onNeu} disabled={laedt}>
          {laedt && <Loader2 className="animate-spin" aria-hidden />} Neu prüfen
        </Button>
      </div>

      {fehler && <FehlerZeile text={fehler} onNeu={onNeu} />}
      {laedt && !check && <LadeZeile text="Lese Kosten aus Venon und Shopify …" />}

      {check && (
        <>
          <Hinweis>
            Quelle: {check.quelle === "venon" ? `Venon${check.venon.shop ? ` (${check.venon.shop})` : ""}` : "eigenes Kostenmodell, ohne Venon"}
            {check.bestellungen30 !== null && `, ${int(check.bestellungen30)} Bestellungen`}
            {check.shopify.verbunden ? `, Shopify mit ${int(check.shopify.variantenMitEk)} von ${int(check.shopify.varianten)} Varianten mit Einkaufspreis` : ", Shopify nicht verbunden"}.
          </Hinweis>
          {check.venon.fehler.length > 0 && <Hinweis ton="warnung">Nicht lesbar: {check.venon.fehler.join(", ")}</Hinweis>}

          {wichtig.length === 0 ? (
            <p className="text-[13px] text-slate-700">Keine Kostenlücke gefunden.</p>
          ) : (
            <ul className="divide-y divide-slate-100 border-y border-slate-100">
              {wichtig.map((b) => (
                <BefundZeile key={b.id} b={b} eur={eur} gewaehlt={auswahl.has(b.id)} onWahl={b.uebernehmbar && b.ziel ? () => umschalten(b.id) : undefined} />
              ))}
            </ul>
          )}

          {hinweise.length > 0 && (
            <details className="group text-[13px]">
              <summary className="flex min-h-9 cursor-pointer list-none items-center gap-1 text-slate-500 hover:text-slate-800 [&::-webkit-details-marker]:hidden">
                <ChevronRight className="h-3.5 w-3.5 transition-transform group-open:rotate-90 motion-reduce:transition-none" aria-hidden />
                {hinweise.length} {hinweise.length === 1 ? "Hinweis" : "Hinweise"} ohne Wirkung auf den Tagesreport
              </summary>
              <ul className="mt-1 divide-y divide-slate-100">
                {hinweise.map((b) => (
                  <BefundZeile key={b.id} b={b} eur={eur} gewaehlt={false} />
                ))}
              </ul>
            </details>
          )}

          {check.hinweise.map((h, i) => (
            <Hinweis key={i}>{h}</Hinweis>
          ))}

          {check.quelle === "venon" && uebernehmbar.length > 0 && (
            <div className="space-y-3 border-t border-slate-100 pt-4">
              {!check.venon.costKey ? (
                <>
                  <p className="text-[13px] text-slate-700">
                    {uebernehmbar.length} {uebernehmbar.length === 1 ? "Einkaufspreis ließe" : "Einkaufspreise ließen"} sich aus Shopify in Venon übernehmen. Dafür braucht Zovany einen
                    zweiten Venon-Schlüssel mit Scope cost:write.
                  </p>
                  <VenonKostenSchluessel clientId={clientId} vorhanden={false} onGespeichert={onNeu} />
                </>
              ) : !bestaetigen ? (
                <div className="flex flex-wrap items-center gap-3">
                  <Button size="sm" disabled={gewaehlt.length === 0} onClick={() => setBestaetigen(true)}>
                    In Venon übernehmen{gewaehlt.length > 0 ? ` (${gewaehlt.length})` : ""}
                  </Button>
                  <span className="text-[12px] text-slate-500">
                    {gewaehlt.length === 0 ? "Einkaufspreise oben ankreuzen, die übernommen werden sollen." : "Nur Einkaufspreise, nichts anderes wird geschrieben."}
                  </span>
                </div>
              ) : (
                <div className="space-y-3" role="group" aria-label="Übernehmen bestätigen">
                  <p className="text-[13px] font-medium text-slate-900">
                    {gewaehlt.length} {gewaehlt.length === 1 ? "Einkaufspreis" : "Einkaufspreise"} in Venon setzen?
                  </p>
                  <ul className="space-y-1 text-[13px]">
                    {gewaehlt.map((b) => (
                      <li key={b.id} className="flex flex-wrap justify-between gap-x-4">
                        <span className="min-w-0 break-words">{b.objekt}</span>
                        <span className="tabular-nums">
                          {typeof b.venonWert === "number" ? `bisher ${eur(b.venonWert)}, ` : ""}neu <strong>{eur(b.ziel!.wert)}</strong> je Stück
                        </span>
                      </li>
                    ))}
                  </ul>
                  <Hinweis>
                    Venon übernimmt die Werte ab jetzt. Ältere Bestellungen behalten ihren bisherigen Einkauf, gespeicherte Tagesreports ändern sich erst beim Neuziehen. Danach liest Zovany
                    die Werte aus Venon zurück.
                  </Hinweis>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={uebernehmen} disabled={schreibt}>
                      {schreibt && <Loader2 className="animate-spin" aria-hidden />} Jetzt in Venon übernehmen
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setBestaetigen(false)} disabled={schreibt}>
                      Abbrechen
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}

          {ergebnis && (
            <div className="space-y-2 border-t border-slate-100 pt-4 text-[13px]" aria-live="polite">
              <p className="font-medium text-slate-900">
                {ergebnis.bestaetigt} von {ergebnis.ergebnisse.length} in Venon bestätigt
              </p>
              <ul className="space-y-1">
                {ergebnis.ergebnisse.map((x) => (
                  <li key={x.id} className="flex flex-wrap justify-between gap-x-4">
                    <span className="min-w-0 break-words">{x.objekt}</span>
                    <span className={cn("tabular-nums", x.ok ? "text-emerald-700" : "text-red-700")}>{x.ok ? `${eur(x.ist)} bestätigt` : x.fehler}</span>
                  </li>
                ))}
              </ul>
              <Hinweis>{ergebnis.hinweis}</Hinweis>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function wertText(x: number | string | null, eur: Geld): string {
  if (x === null) return LEER;
  return typeof x === "number" ? eur(x) : x;
}

function BefundZeile({ b, eur, gewaehlt, onWahl }: { b: KostenBefund; eur: Geld; gewaehlt: boolean; onWahl?: () => void }) {
  const s = SCHWERE[b.schwere];
  return (
    <li className="@container py-3">
      <div className="grid gap-x-6 gap-y-2 @lg:grid-cols-[minmax(0,1fr)_auto]">
        <div className="flex min-w-0 gap-2.5">
          {onWahl && (
            <input
              type="checkbox"
              checked={gewaehlt}
              onChange={onWahl}
              aria-label={`Einkaufspreis für ${b.objekt} in Venon übernehmen`}
              className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-slate-900"
            />
          )}
          <div className="min-w-0 space-y-0.5 text-[13px]">
            <div className="break-words font-medium text-slate-900">
              {b.objekt} <span className={cn("ml-1 text-[12px] font-normal", s.text)}>{s.label}</span>
            </div>
            <p className="text-slate-600">{b.vorschlag}</p>
            {b.beispiele.length > 0 && (
              <p className="text-[12px] text-slate-500">
                Belege: {b.beispiele.join(", ")}
                {b.bestellungen30 !== null && b.bestellungen30 > b.beispiele.length ? ` und ${b.bestellungen30 - b.beispiele.length} weitere` : ""}
              </p>
            )}
          </div>
        </div>
        <dl className="grid grid-cols-[auto_auto] content-start gap-x-3 gap-y-0.5 text-[12px] tabular-nums @lg:text-right">
          {b.venonWert !== null && (
            <>
              <dt className="text-slate-500">Venon</dt>
              <dd>{wertText(b.venonWert, eur)}</dd>
            </>
          )}
          {b.shopifyWert !== null && (
            <>
              <dt className="text-slate-500">Shopify</dt>
              <dd>{wertText(b.shopifyWert, eur)}</dd>
            </>
          )}
          {b.bestellungen30 !== null && (
            <>
              <dt className="text-slate-500">Bestellungen 30 Tage</dt>
              <dd>{int(b.bestellungen30)}</dd>
            </>
          )}
          <dt className="text-slate-500">Gewinn zu hoch um</dt>
          <dd className={cn("font-semibold", b.wirkung30 !== null && b.wirkung30 > 0 && "text-red-700")} title={b.wirkungBasis ?? "nicht aus echten Positionen rechenbar"}>
            {b.wirkung30 === null ? "nicht rechenbar" : eur(b.wirkung30)}
          </dd>
        </dl>
      </div>
    </li>
  );
}
