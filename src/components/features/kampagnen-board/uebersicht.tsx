"use client";

/**
 * KAMPAGNEN-BOARD · Antwort oben (APP-STRUKTUR-DOKTRIN B2), für alle drei Reiter gleich:
 * CPA nach Klick als Hauptzahl mit einem Satz gegen das Ziel (die einzige Wertungsfarbe), daneben Ausgaben, was live
 * läuft, was geplant ist und was auf Freigabe wartet. Darunter einmal die Herkunft der Zahlen.
 *
 * Gezählt wird, was im Board steht (Plan und aktive Kampagnen aus dem Konto). Beendete Kampagnen stehen im Archiv
 * und zählen hier nicht mit. Nichts wird geschätzt: fehlt ein Wert, steht „keine Daten“.
 */

import type { Kennzahl } from "@/components/app/baukasten";
import { cn } from "@/lib/utils";
import type { BoardAnsicht } from "@/types/kampagnen-board";
import type { CreativeKarte } from "@/types/whiteboard";
import { cpaTon } from "./bausteine";
import { KEINE_DATEN, betragText, geld, geldKurz, kaeufe, spanne, zeitpunkt } from "./format";
import { anzeigenZaehlen } from "./kopfzahlen";

function mehrzahl(n: number, eins: string, viele: string) {
  return `${n} ${n === 1 ? eins : viele}`;
}

export function uebersichtWerte(a: BoardAnsicht, freigaben: CreativeKarte[]): Kennzahl[] {
  const waehrung = a.client.waehrung;
  const sichtbar = a.kampagnen.filter((k) => !(k.quelle === "konto" && k.status === "archiviert"));
  const anz = anzeigenZaehlen(a);
  const kampagnenLive = sichtbar.filter((k) => k.status === "live").length;

  let spend = 0;
  let klick = 0;
  let mitZahlen = false;
  for (const k of a.kampagnen) {
    if (!k.zahlen) continue;
    mitZahlen = true;
    spend += k.zahlen.spend;
    klick += k.zahlen.kaeufeKlick;
  }
  const cpa = mitZahlen && klick > 0 ? spend / klick : null;
  const z = a.kopf.zielCpa;
  const zielKonto = z && z.wert !== null && waehrung && z.waehrung.toUpperCase() === waehrung.toUpperCase() ? z.wert : null;
  const ton = cpaTon(cpa, zielKonto);
  const offeneFreigaben = freigaben.filter((c) => c.approvalStatus !== "approved").length;

  return [
    {
      label: "Ausgaben",
      wert: mitZahlen ? (geld(spend, waehrung, 0) ?? KEINE_DATEN) : KEINE_DATEN,
      zusatz: a.kopf.tagesbudgetLive !== null ? `Tagesbudget live ${geldKurz(a.kopf.tagesbudgetLive, waehrung)}` : "Tagesbudget live: keine Daten",
    },
    {
      label: "CPA nach Klick",
      wert: cpa !== null ? (geld(cpa, waehrung) ?? KEINE_DATEN) : mitZahlen ? "kein Kauf" : KEINE_DATEN,
      zusatz: [mitZahlen ? `${kaeufe(klick)} Käufe` : null, betragText(z) ? `Ziel ${betragText(z)}` : "kein Ziel-CPA im Plan"].filter(Boolean).join(", "),
      ton: ton ?? "neutral",
    },
    {
      label: "Kampagnen live",
      wert: String(kampagnenLive),
      zusatz: `${mehrzahl(anz.live, "Anzeige", "Anzeigen")} live, ${anz.pausiert} pausiert`,
    },
    {
      label: "Anzeigen geplant",
      wert: String(anz.geplant + anz.entwurf),
      zusatz: `${anz.geplant} fertig geplant, ${mehrzahl(anz.entwurf, "Entwurf", "Entwürfe")}`,
    },
    {
      label: "Zur Freigabe",
      wert: String(offeneFreigaben),
      zusatz: offeneFreigaben ? "Creatives warten auf dein Ja" : "nichts offen",
    },
  ];
}

/** Eine Zeile Herkunft: Konto, Stand, Zeitraum, Zählweise, letzte Planänderung */
export function QuellenZeile({ ansicht }: { ansicht: BoardAnsicht }) {
  const m = ansicht.meta;
  const konto = ansicht.client.kontoName || ansicht.client.kontoId;
  const zeitraum = spanne(ansicht.zeitraum.von, ansicht.zeitraum.bis);
  return (
    <>
      Meta{konto ? `, Konto ${konto}` : ""}, {m.letzterImport ? `gelesen am ${zeitpunkt(m.letzterImport)}` : "noch nie gelesen"}. Zahlen {zeitraum ?? "ohne Zeitraum"}, Käufe 7 Tage nach Klick, ohne beendete Kampagnen.
      {ansicht.plan.geaendertAm ? ` Plan zuletzt geändert am ${zeitpunkt(ansicht.plan.geaendertAm)}${ansicht.plan.geaendertVon ? ` von ${ansicht.plan.geaendertVon}` : ""}.` : ""}
    </>
  );
}

const TON_TEXT = { gut: "text-emerald-700", schlecht: "text-red-600", neutral: "text-slate-900" } as const;

/** Satz unter der Hauptzahl: Käufe und das Ziel aus dem Plan, sonst nichts dazuerfunden */
function cpaSatz(a: BoardAnsicht, cpa: Kennzahl): string {
  const z = a.kopf.zielCpa;
  const ziel = betragText(z);
  const erstes = typeof cpa.zusatz === "string" ? cpa.zusatz.split(", ")[0] : null;
  const teile = [erstes && erstes.endsWith("Käufe") ? `${erstes} nach Klick` : null];
  if (ziel) teile.push(`Ziel ${ziel}`);
  let satz = teile.filter(Boolean).join(", ");
  if (cpa.ton === "gut") satz += ". Unter dem Ziel.";
  else if (cpa.ton === "schlecht") satz += ". Über dem Ziel.";
  else if (!ziel) satz += satz ? ". Kein Ziel-CPA im Plan." : "Kein Ziel-CPA im Plan.";
  else satz += ".";
  return satz;
}

/**
 * Hauptzahl links groß (die mutige Stelle der Seite), die vier Nebenzahlen rechts in einer Reihe mit feinen Linien.
 * Richtet sich nach der eigenen Breite: schmal untereinander, Nebenzahlen zu zweit.
 */
export function BoardUebersicht({ ansicht, freigaben, zeitraumText }: { ansicht: BoardAnsicht; freigaben: CreativeKarte[]; zeitraumText?: string }) {
  const [ausgaben, cpa, ...rest] = uebersichtWerte(ansicht, freigaben);
  const neben = [ausgaben, ...rest];
  return (
    <div className="@container">
      <div className="grid gap-x-7 gap-y-5 border-b border-slate-200 pb-4 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] @4xl:items-end">
        <div className="min-w-0">
          <p className="text-[12px] font-medium text-slate-500">
            {cpa.label}
            {zeitraumText ? `, ${zeitraumText}` : ""}
          </p>
          <p className={cn("zahl mt-1.5 text-[38px] font-semibold leading-none tracking-[-0.04em] @md:text-[46px]", TON_TEXT[cpa.ton ?? "neutral"])}>{cpa.wert}</p>
          <p className="mt-2 max-w-[44ch] text-[13px] text-slate-600">{cpaSatz(ansicht, cpa)}</p>
        </div>
        <dl className="grid grid-cols-2 gap-y-4 @2xl:grid-cols-4 @2xl:border-l @2xl:border-slate-200">
          {neben.map((k) => (
            <div key={k.label} className="min-w-0 pr-3 @2xl:border-r @2xl:border-slate-200 @2xl:px-3.5">
              <dt className="text-[12px] text-slate-500">{k.label}</dt>
              <dd className="zahl mt-1 text-[21px] font-medium tracking-[-0.02em] text-slate-900">{k.wert}</dd>
              {k.zusatz && <dd className="text-[12px] leading-snug text-slate-500">{k.zusatz}</dd>}
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
