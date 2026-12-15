"use client";

/**
 * SEITEN-ANALYSE · Bilder: wie viele Bilder die Besucher sehen und welche.
 *
 * In den Bildern wird viel erklärt. Deshalb steht oben ein Satz („Die Hälfte der Besucher sieht höchstens 2 von 8
 * Bildern“), darunter die Verteilung „k von n gesehen“ und eine Reihe nummerierter Bildkacheln: je Bild der Anteil der
 * Sitzungen, die es gesehen haben, als Balken unter der Kachel. So liest man die Abfallkurve von Bild 1 bis n an den
 * Bildern selbst ab. Die Kachel zeigt das echte Bild, wenn das Theme den Dateinamen meldet, sonst Nummer und Alt-Text.
 * Vor dem Theme-Stand mit den Bild-Ereignissen steht ein ruhiger Vermerk, nie eine 0.
 */

import { useState } from "react";
import { Play } from "lucide-react";
import { cn } from "@/lib/utils";
import { BELASTBAR_AB_SITZUNGEN, type BildZeile, type BilderAuswertung, type BilderBlock, type BilderSeite } from "@/types/seiten-analyse";
import { anzahl, prozent } from "../kampagnen-board/seiten-funnel/daten";
import { BALKEN } from "../kampagnen-board/seiten-funnel/teile";
import { POSTHOG_GERAET, geraetName, type GeraetWahl } from "./daten";
import { QuelleAufklapper } from "./quelle";

const eineStelle = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Auswertung für das gewählte Gerät; fehlt es, null (nichts wird aus einem anderen Gerät übernommen) */
export function auswertungFuer(liste: BilderAuswertung[], wahl: GeraetWahl): BilderAuswertung | null {
  const geraet = POSTHOG_GERAET[wahl];
  return (geraet ? liste.find((x) => x.geraet === geraet) : liste.find((x) => x.geraet === "alle")) ?? null;
}

export function BilderAbschnitt({ block, seite, geraet }: { block: BilderBlock; seite: BilderSeite | null; geraet: GeraetWahl }) {
  const galerie = seite ? auswertungFuer(seite.galerie, geraet) : null;
  const inhalt = seite ? auswertungFuer(seite.inhalt, geraet) : null;
  const wo = geraet === "alle" ? "alle Geräte" : geraetName(POSTHOG_GERAET[geraet] ?? "");
  const andere = seite && !galerie && !inhalt ? [...seite.galerie, ...seite.inhalt].filter((x) => x.geraet !== "alle").map((x) => geraetName(x.geraet)) : [];

  return (
    <div className="min-w-0">
      {!block.gemessen ? (
        <p className="max-w-[70ch] text-[13px] leading-relaxed text-slate-600">
          Nicht gemessen. Die Shops melden gesehene Bilder erst mit dem Theme-Stand vom 29.09.2026 (gallery_image_viewed und page_image_viewed). Ab dem ersten Import danach steht hier, wie viele Bilder die Besucher sehen.
        </p>
      ) : !seite || (!galerie && !inhalt) ? (
        <p className="max-w-[70ch] text-[13px] leading-relaxed text-slate-600">
          {andere.length
            ? `Für ${wo} hat diese Seite im Zeitraum keine Bilder gemeldet. Gemessen ist ${[...new Set(andere)].join(" und ")}: wähle oben das andere Gerät.`
            : "Für diese Seite hat das Theme im Zeitraum keine Bilder gemeldet: sie hat weder eine Galerie noch große Bilder im Inhalt, oder sie läuft noch auf dem alten Theme-Stand."}
        </p>
      ) : (
        <div className="space-y-10">
          {galerie && <Auswertung titel="Galerie" a={galerie} was="galerie" />}
          {inhalt && <Auswertung titel="Bilder im Seiteninhalt" a={inhalt} was="seite" />}
          {!galerie && <p className="text-[13px] text-slate-600">Galerie: für {wo} nicht gemessen.</p>}
          {!inhalt && <p className="text-[13px] text-slate-600">Bilder im Seiteninhalt: für {wo} nicht gemessen.</p>}
        </div>
      )}
      <QuelleAufklapper quelle={block.quelle} was="Bilder" className="mt-1" />
    </div>
  );
}

function Auswertung({ titel, a, was }: { titel: string; a: BilderAuswertung; was: "galerie" | "seite" }) {
  const n = a.gesamt ?? 0;
  const hoechste = Math.max(0.0001, ...a.verteilung.map((v) => v.anteil));
  return (
    <div className="min-w-0">
      <h3 className="text-[13px] font-semibold text-slate-900">{titel}</h3>
      <p className="mt-1 max-w-[52ch] text-pretty text-[18px] font-semibold leading-snug tracking-tight text-slate-900">{a.satz ?? "Für diese Bilder liegt keine Verteilung vor."}</p>
      <p className="mt-1 text-[12px] text-slate-500">
        {anzahl(a.sitzungen)} {a.sitzungen === 1 ? "Sitzung" : "Sitzungen"} mit Seitenaufruf, {a.geraet === "alle" ? "alle Geräte" : geraetName(a.geraet)}
        {a.alleGesehen !== null ? `, alle ${n} Bilder sehen ${prozent(a.alleGesehen)}` : ""}.{was === "galerie" ? " Bild 1 ist meist sofort sichtbar." : ""}
      </p>
      {!a.belastbar && (
        <p className="mt-2 w-fit rounded-md border border-dashed border-slate-400 px-1.5 py-0.5 text-[12px] font-medium text-slate-700">nur Richtung, unter {BELASTBAR_AB_SITZUNGEN} Sitzungen</p>
      )}

      <div className="mt-5 grid gap-x-10 gap-y-8 @4xl:grid-cols-[minmax(0,1fr)_17rem]">
        <Kacheln bilder={a.bilder} was={was} />

        <figure className="min-w-0">
          <figcaption className="mb-2 text-[12px] text-slate-500">So viele Bilder sieht eine Sitzung</figcaption>
          <table className="w-full text-[13px]">
            <caption className="sr-only">Verteilung: wie viele Bilder eine Sitzung gesehen hat</caption>
            <thead className="sr-only">
              <tr>
                <th scope="col">Gesehene Bilder</th>
                <th scope="col">Anteil</th>
                <th scope="col">Sitzungen</th>
              </tr>
            </thead>
            <tbody>
              {a.verteilung.map((v) => (
                <tr key={v.gesehen} title={`${v.gesehen} von ${n} Bildern gesehen: ${anzahl(v.sitzungen)} Sitzungen, ${prozent(v.anteil)}`} className={cn(a.median === v.gesehen && "font-semibold")}>
                  <th scope="row" className="w-[4.5rem] whitespace-nowrap py-1 pr-2 text-left font-[inherit] tabular-nums text-slate-700">
                    {v.gesehen} von {n}
                  </th>
                  <td className="py-1 pr-3">
                    <span aria-hidden className="relative block h-2 overflow-hidden rounded-sm bg-slate-100">
                      {v.anteil > 0 && <span className="absolute inset-y-0 left-0 rounded-r-[3px]" style={{ width: `max(${(v.anteil / hoechste) * 100}%, 2px)`, background: BALKEN }} />}
                    </span>
                  </td>
                  <td className="w-14 py-1 text-right tabular-nums text-slate-900">{prozent(v.anteil)}</td>
                  <td className="w-10 py-1 text-right tabular-nums text-slate-500">{anzahl(v.sitzungen)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {a.median !== null && <p className="mt-2 text-[12px] text-slate-500">Fett: der Median. Mindestens die Hälfte der Sitzungen sieht höchstens so viele Bilder.</p>}
        </figure>
      </div>
    </div>
  );
}

/** Reihe nummerierter Bildkacheln mit dem Anteil als Balken darunter */
function Kacheln({ bilder, was }: { bilder: BildZeile[]; was: "galerie" | "seite" }) {
  return (
    <ol aria-label={was === "galerie" ? "Bilder der Galerie in ihrer Reihenfolge" : "Bilder im Seiteninhalt in ihrer Reihenfolge"} className={cn("grid gap-x-3 gap-y-5", was === "galerie" ? "grid-cols-[repeat(auto-fill,minmax(4.75rem,1fr))]" : "grid-cols-[repeat(auto-fill,minmax(7rem,1fr))]")}>
      {bilder.map((b) => (
        <Kachel key={b.bild} b={b} />
      ))}
    </ol>
  );
}

function Kachel({ b }: { b: BildZeile }) {
  const [kaputt, setKaputt] = useState(false);
  const anteil = b.anteil ?? 0;
  const titel = [
    `Bild ${b.bild}${b.medium === "video" ? " (Video)" : ""}`,
    `${anzahl(b.gesehen)} Sitzungen haben es gesehen${b.anteil === null ? "" : `, ${prozent(b.anteil)}`}`,
    b.danachKaufknopf === null ? null : `${anzahl(b.danachKaufknopf)} klickten danach den Kaufknopf`,
    b.bildschirme === null ? null : `${eineStelle.format(b.bildschirme)} Bildschirme tief`,
    b.datei,
    b.alt,
  ]
    .filter(Boolean)
    .join("\n");
  return (
    <li title={titel} className="min-w-0">
      <span className="relative block aspect-square overflow-hidden rounded-[5px] border border-slate-200 bg-slate-100">
        {b.url && !kaputt ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={b.url} alt={b.alt ?? ""} loading="lazy" draggable={false} onError={() => setKaputt(true)} className="absolute inset-0 block size-full object-cover" />
        ) : (
          <span className="absolute inset-x-0 bottom-0 top-7 overflow-hidden px-1.5 text-[11px] leading-tight text-slate-500 [overflow-wrap:anywhere]">{b.alt ? (b.alt.length > 48 ? `${b.alt.slice(0, 47)}…` : b.alt) : ""}</span>
        )}
        <span className="absolute left-1 top-1 inline-flex min-w-5 items-center justify-center gap-0.5 rounded-[3px] bg-white/90 px-1 text-[11px] font-semibold tabular-nums leading-5 text-slate-900">
          {b.medium === "video" && <Play className="size-2.5" aria-hidden />}
          {b.bild}
        </span>
      </span>
      <span aria-hidden className="relative mt-1.5 block h-2 overflow-hidden rounded-sm bg-slate-100">
        {anteil > 0 && <span className="absolute inset-y-0 left-0 rounded-r-[3px]" style={{ width: `max(${Math.min(1, anteil) * 100}%, 2px)`, background: BALKEN }} />}
      </span>
      <span className="mt-1 block text-[13px] font-semibold tabular-nums leading-tight text-slate-900">{prozent(b.anteil) ?? ""}</span>
      <span className="block text-[11px] tabular-nums leading-tight text-slate-500">
        {anzahl(b.gesehen)} gesehen
        {b.danachKaufknopf !== null && b.gesehen > 0 && <span className="block">danach Kaufknopf {anzahl(b.danachKaufknopf)}</span>}
        {b.bildschirme !== null && <span className="block">{eineStelle.format(b.bildschirme)} Bildschirme tief</span>}
      </span>
      <span className="sr-only">
        {b.medium === "video" ? "Video" : "Bild"} {b.bild}
        {b.alt ? `, ${b.alt}` : ""}
      </span>
    </li>
  );
}
