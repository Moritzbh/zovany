"use client";

/**
 * SEITEN-ANALYSE · Seitenverlauf in Zahlen: die kompakte Zusammenfassung unter „Seite lesen“.
 *
 * Absicht: Du willst die Reichweite der ganzen Seite auf einen Blick sehen und die gemessenen Schritte und Maße
 * daneben nachlesen. Die echte Seite mit Marken und Abschnitten steht darüber in „Seite lesen“.
 *
 * Links die ganze Seite in einem Maßstab (kein gestauchter Rest): ein schmales Rechteck mit dem Ende des ersten
 * Bildschirms, Kaufblock und Kaufknopf an ihrer Höhe, daneben an derselben Höhenachse die Erreichenskurve. Unter fünf
 * Sitzungen mit Tiefe steht statt der Fläche je Sitzung ein Strich an ihrer Tiefe: eine Fläche aus drei Sitzungen
 * sähe aus wie eine Aussage und ist keine. Fehlen die Positionen, bleibt die Kurve. Nichts wird geschätzt.
 */

import { useId, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { BELASTBAR_AB_SITZUNGEN, MARKEN_AB_SITZUNGEN, SEITENVERLAUF_SCHRITTE, type Quelle, type SeitenverlaufGeraet, type SeitenverlaufSchritt, type SeitenverlaufSeite } from "@/types/seiten-analyse";
import { FUNNEL_SCHRITT_LABEL } from "@/types/seiten-funnel";
import { anzahl, prozent } from "../kampagnen-board/seiten-funnel/daten";
import { ABBRUCH, BALKEN, OHNE_KAUFKNOPF_TEXT } from "../kampagnen-board/seiten-funnel/teile";
import { geraetName, type GeraetWahl } from "./daten";
import { QuelleAufklapper } from "./quelle";
import { achsenMarken, geometrieGanz, kurvenPunkte, yFuer, type Geometrie, type KurvenPunkt } from "./seitenverlauf-geometrie";
import { FOKUS, Vermerk } from "./teile";

const ganzProzent = new Intl.NumberFormat("de-DE", { style: "percent", maximumFractionDigits: 0 });
const eineStelle = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const anteilText = (x: number): string => ganzProzent.format(x);
const tiefeText = (b: number): string => `${eineStelle.format(b)} ${Math.abs(b - 1) < 0.05 ? "Bildschirm" : "Bildschirme"}`;
const pixelText = (x: number | null | undefined): string | null => (x === null || x === undefined ? null : `${anzahl(x)} px`);

/** Höhe der Zeichnung höchstens und mindestens, Breite des Seitenrechtecks */
const BUDGET = 420;
const MIN_HOEHE = 220;
const MAX_BREITE = 120;
const MIN_BREITE = 44;

/** Gerät der Wahl im Seitenverlauf; bei „alle“ das Gerät mit den meisten Sitzungen */
export function geraetDerWahl(seite: SeitenverlaufSeite, wahl: GeraetWahl): SeitenverlaufGeraet | null {
  if (wahl === "handy") return seite.geraete.find((g) => g.geraet === "Mobile") ?? null;
  if (wahl === "desktop") return seite.geraete.find((g) => g.geraet === "Desktop") ?? null;
  return [...seite.geraete].sort((a, b) => b.sitzungen - a.sitzungen)[0] ?? null;
}

export interface SeitenverlaufProps {
  seite: SeitenverlaufSeite;
  geraet: GeraetWahl;
  quelle: Quelle;
}

export function Seitenverlauf(p: SeitenverlaufProps) {
  const hid = useId();
  const { seite } = p;
  const g = geraetDerWahl(seite, p.geraet);
  const ersatz = !g ? geraetDerWahl(seite, "alle") : null;

  return (
    <section aria-labelledby={hid} className="min-w-0 border-t border-slate-100 pt-8">
      <h2 id={hid} className="text-[17px] font-semibold tracking-tight text-slate-900">
        Seitenverlauf in Zahlen
      </h2>
      <p className="mt-0.5 text-[13px] text-slate-500">
        {g
          ? `${geraetName(g.geraet)}${p.geraet === "alle" ? " (das Gerät mit den meisten Sitzungen)" : ""}, ${anzahl(g.sitzungen)} ${g.sitzungen === 1 ? "Sitzung" : "Sitzungen"}, davon ${anzahl(g.mitTiefe)} mit gemessener Tiefe. Die ganze Seite in einem Maßstab.`
          : "Reichweite, gemessene Schritte und Maße der Seite."}
      </p>

      {g ? (
        <Inhalt key={`${seite.seite}|${g.geraet}`} seite={seite} g={g} />
      ) : (
        <p className="mt-5 rounded-lg border border-dashed border-slate-300 px-4 py-5 text-[13px] text-slate-600">
          Für {p.geraet === "handy" ? "das Handy" : "den Desktop"} hat diese Seite im Zeitraum keine Sitzung.{ersatz ? ` Gemessen ist ${geraetName(ersatz.geraet)} mit ${anzahl(ersatz.sitzungen)} Sitzungen: wähle oben das andere Gerät.` : ""}
        </p>
      )}
      <QuelleAufklapper quelle={p.quelle} was="Seitenverlauf" className="mt-1" />
    </section>
  );
}

function Inhalt({ seite, g }: { seite: SeitenverlaufSeite; g: SeitenverlaufGeraet }) {
  const geo = useMemo(() => (g.seitenHoehe && g.fensterHoehe ? geometrieGanz({ seitenHoehe: g.seitenHoehe, fensterHoehe: g.fensterHoehe, fensterBreite: g.fensterBreite, budget: BUDGET, maxBreite: MAX_BREITE, minBreite: MIN_BREITE, minHoehe: MIN_HOEHE }) : null), [g]);
  const punkte = useMemo(() => (geo ? kurvenPunkte(g, geo.bildschirme) : []), [g, geo]);

  const vermerke = [
    !g.position ? "Position von Kaufblock und Kaufknopf wird ab dem nächsten Theme-Stand gemessen." : null,
    !seite.hatKaufknopf ? `Auf dieser Zielseite wurde kein Kaufknopf gemeldet (${OHNE_KAUFKNOPF_TEXT}).` : null,
    g.mitTiefe > 0 && g.mitTiefe < BELASTBAR_AB_SITZUNGEN ? `Nur Richtung: ${anzahl(g.mitTiefe)} ${g.mitTiefe === 1 ? "Sitzung" : "Sitzungen"} mit gemessener Tiefe, unter ${BELASTBAR_AB_SITZUNGEN}.` : null,
    g.hoeheQuelle === "posthog" ? "Seitenhöhe und Fensterhöhe sind aus den Scroll-Werten von PostHog gerechnet, bis das Theme sie meldet." : null,
  ].filter((x): x is string => !!x);

  return (
    <div className="mt-5 grid gap-x-8 gap-y-6 @3xl:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="min-w-0">
        {geo && punkte.length ? (
          <Bild seite={seite} g={g} geo={geo} punkte={punkte} />
        ) : (
          <p className="rounded-lg border border-dashed border-slate-300 px-4 py-5 text-[13px] text-slate-600">Für dieses Gerät ist keine Tiefe gemessen. PostHog meldet sie beim Verlassen der Seite ($pageleave), im Ausschnitt kam keins an.</p>
        )}
      </div>

      <div className="min-w-0 space-y-5 @3xl:border-l @3xl:border-slate-200 @3xl:pl-8">
        <Schritte g={g} />
        <Masse g={g} />
        {vermerke.length > 0 && (
          <Vermerk className="space-y-1">
            {vermerke.map((v) => (
              <span key={v} className="block">
                {v}
              </span>
            ))}
          </Vermerk>
        )}
      </div>
    </div>
  );
}

// ─────────────── Bild ───────────────

const LINIE = "var(--color-slate-400)";
const KAUFBLOCK = "color-mix(in srgb, var(--wb-balken) 22%, transparent)";

function Bild({ seite, g, geo, punkte }: { seite: SeitenverlaufSeite; g: SeitenverlaufGeraet; geo: Geometrie; punkte: KurvenPunkt[] }) {
  const [aktiv, setAktiv] = useState<number | null>(null);
  const fenster = g.fensterHoehe as number;
  const p = g.position;
  const y = (pixel: number) => yFuer(geo, pixel / fenster);
  const yFalz = yFuer(geo, 1);
  const yBlock = p?.blockOben !== null && p?.blockOben !== undefined ? y(p.blockOben) : null;
  const yBlockEnde = p?.blockUnten !== null && p?.blockUnten !== undefined ? y(p.blockUnten) : null;
  const yKnopf = p ? y(p.knopfOben) : null;
  const bis = g.bisKaufknopf;
  // Unter fünf Sitzungen trägt eine Fläche nichts: je Sitzung ein Strich an ihrer Tiefe
  const einzeln = g.mitTiefe < MARKEN_AB_SITZUNGEN ? (g.seiteLesen?.einzeln ?? []) : [];
  const alsStriche = g.mitTiefe < MARKEN_AB_SITZUNGEN;

  const flaeche = `M 0 0 ${punkte.map((k) => `L ${k.anteil * 100} ${yFuer(geo, k.bildschirme)}`).join(" ")} L 0 ${geo.hoehe} Z`;
  // Treppe innerhalb der Zeichnung halten: bei 100 Prozent läge die Linie sonst zur Hälfte außerhalb
  const linie = punkte.map((k, i) => `${i ? "L" : "M"} ${Math.min(99.4, k.anteil * 100)} ${yFuer(geo, k.bildschirme)}`).join(" ");
  const a = aktiv !== null ? punkte[aktiv] : null;
  const marken = achsenMarken(geo);

  function naechster(yZiel: number): number {
    let best = 0;
    let abstand = Infinity;
    punkte.forEach((k, i) => {
      const dy = Math.abs(yFuer(geo, k.bildschirme) - yZiel);
      if (dy < abstand) [best, abstand] = [i, dy];
    });
    return best;
  }

  function taste(e: React.KeyboardEvent) {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown" && e.key !== "Escape" && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    if (e.key === "Escape") return setAktiv(null);
    if (e.key === "Home") return setAktiv(0);
    if (e.key === "End") return setAktiv(punkte.length - 1);
    setAktiv((i) => Math.max(0, Math.min(punkte.length - 1, (i ?? (e.key === "ArrowDown" ? -1 : punkte.length)) + (e.key === "ArrowDown" ? 1 : -1))));
  }

  const beschreibung = [
    `Seitenverlauf ${seite.name}, ${geraetName(g.geraet)}.`,
    `Die Seite ist ${tiefeText(geo.bildschirme)} lang.`,
    p && g.fensterHoehe ? `Der Kaufknopf liegt ${tiefeText(p.knopfOben / g.fensterHoehe)} tief.` : "Die Position von Kaufblock und Kaufknopf ist nicht gemessen.",
    bis ? `${anteilText(bis.anteil)} der Sitzungen kommen bis zum Kaufknopf.` : "",
    alsStriche && einzeln.length ? `${einzeln.length === 1 ? "Eine Sitzung" : `${einzeln.length} Sitzungen`} mit gemessener Tiefe: ${einzeln.map((t) => tiefeText(t / fenster)).join(", ")}.` : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <figure className="min-w-0 max-w-[40rem]">
      <figcaption className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-xs text-slate-600">
        <span>Tiefe in Bildschirmen. {alsStriche ? "Jeder Strich ist eine Sitzung an ihrer erreichten Tiefe." : "Breite der Fläche: Anteil der Sitzungen, die so tief kommen."}</span>
        <span aria-live="polite" className="tabular-nums text-slate-900">
          {a && !alsStriche ? `${tiefeText(a.bildschirme)} tief: ${prozent(a.anteil)} kommen so weit` : ""}
        </span>
      </figcaption>

      <div
        role="group"
        tabIndex={0}
        aria-label={`${beschreibung}${alsStriche ? "" : " Mit den Pfeiltasten nach oben und unten eine Tiefe wählen."}`}
        onKeyDown={alsStriche ? undefined : taste}
        onBlur={() => setAktiv(null)}
        onPointerLeave={() => setAktiv(null)}
        onPointerMove={alsStriche ? undefined : (e) => setAktiv(naechster(e.clientY - e.currentTarget.getBoundingClientRect().top))}
        onPointerDown={alsStriche ? undefined : (e) => setAktiv(naechster(e.clientY - e.currentTarget.getBoundingClientRect().top))}
        className={cn("relative grid touch-pan-y grid-cols-[1.5rem_auto_minmax(0,1fr)] gap-x-2 rounded-sm", FOKUS, "focus-visible:ring-offset-4")}
        style={{ height: geo.hoehe }}
      >
        <div aria-hidden className="relative text-right text-[11px] tabular-nums text-slate-600">
          {marken.map((b) => (
            <span key={b} className="absolute right-0 -translate-y-1/2 leading-tight" style={{ top: yFuer(geo, b) }}>
              {b}
            </span>
          ))}
        </div>

        {/* Die Seite */}
        <div aria-hidden className="relative" style={{ width: geo.breite, height: geo.hoehe }}>
          <div className="absolute inset-0 rounded-md border border-slate-300 bg-slate-50" />
          {yBlock !== null && yBlockEnde !== null && yBlockEnde > yBlock && <div className="absolute inset-x-px" style={{ top: yBlock, height: Math.max(3, yBlockEnde - yBlock), background: KAUFBLOCK }} />}
          {yKnopf !== null && <div className="absolute rounded-[2px]" style={{ top: yKnopf, left: "14%", right: "14%", height: 5, background: BALKEN, boxShadow: "0 0 0 2px var(--z-card, #fff)" }} />}
          <div className="absolute inset-x-0 h-px" style={{ top: yFalz, background: LINIE }} />
        </div>

        {/* Die Erreichenskurve */}
        <div className="relative min-w-0" style={{ height: geo.hoehe }}>
          {alsStriche ? (
            <div aria-hidden className="absolute inset-0 border-l border-slate-200">
              {einzeln.map((t, i) => (
                <span key={`${t}-${i}`} className="absolute left-0 flex -translate-y-1/2 items-center gap-2" style={{ top: Math.min(geo.hoehe - 1, Math.max(1, y(t))) }}>
                  <span className="block h-0.5 w-7 rounded-full" style={{ background: BALKEN }} />
                  <span className="whitespace-nowrap text-[12px] tabular-nums leading-none text-slate-700">{tiefeText(t / fenster)}</span>
                </span>
              ))}
            </div>
          ) : (
            <svg role="img" aria-label={beschreibung} viewBox={`0 0 100 ${geo.hoehe}`} preserveAspectRatio="none" className="absolute left-0 top-0 block w-full" style={{ height: geo.hoehe }}>
              <path d={flaeche} fill={BALKEN} fillOpacity={0.1} />
              <path d={linie} fill="none" stroke={BALKEN} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            </svg>
          )}
          <div aria-hidden className="absolute inset-x-0 h-px" style={{ top: yFalz, background: LINIE }} />

          {yKnopf !== null && bis && !alsStriche && (
            <div aria-hidden className="absolute inset-x-0 flex h-1" style={{ top: yKnopf + 1.5 }}>
              <span className="block h-full rounded-l-[2px]" style={{ width: `${bis.anteil * 100}%`, background: BALKEN }} />
              <span className="block h-full flex-1 rounded-r-[2px]" style={{ background: ABBRUCH, marginLeft: bis.anteil > 0 && bis.anteil < 1 ? 2 : 0 }} />
            </div>
          )}
        </div>

        {a && !alsStriche && (
          <div aria-hidden className="pointer-events-none absolute inset-x-0" style={{ top: yFuer(geo, a.bildschirme) }}>
            <span className="absolute inset-x-0 block h-px bg-slate-500" />
          </div>
        )}
      </div>

      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-slate-600">
        <li className="inline-flex items-center gap-1.5">
          <span aria-hidden className="inline-block h-px w-4" style={{ background: LINIE }} /> Ende des ersten Bildschirms
        </li>
        {p && (
          <>
            <li className="inline-flex items-center gap-1.5">
              <span aria-hidden className="inline-block size-2.5 rounded-[2px]" style={{ background: KAUFBLOCK }} /> Kaufblock
            </li>
            <li className="inline-flex items-center gap-1.5">
              <span aria-hidden className="inline-block h-1.5 w-4 rounded-[2px]" style={{ background: BALKEN }} /> Kaufknopf{bis ? `, ${anteilText(bis.anteil)} kommen so weit` : ""}
            </li>
          </>
        )}
      </ul>

      <div className="sr-only">
        <table>
          <caption>
            Erreichte Tiefe auf {seite.name}, {geraetName(g.geraet)}
          </caption>
          <thead>
            <tr>
              <th scope="col">Tiefe in Bildschirmen</th>
              <th scope="col">Anteil der Sitzungen, die so tief kommen</th>
            </tr>
          </thead>
          <tbody>
            {punkte.map((k) => (
              <tr key={k.bildschirme}>
                <th scope="row">{eineStelle.format(k.bildschirme)}</th>
                <td>{prozent(k.anteil)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

// ─────────────── Rechte Spalte ───────────────

function Schritte({ g }: { g: SeitenverlaufGeraet }) {
  return (
    <div className="min-w-0">
      <h3 className="text-[13px] font-semibold text-slate-900">Gemessene Schritte</h3>
      <p className="text-[12px] text-slate-500">Ereignisse des Shops, je Sitzung dieser Seite.</p>
      <dl className="mt-2 divide-y divide-slate-100 border-y border-slate-100">
        {SEITENVERLAUF_SCHRITTE.map((s: SeitenverlaufSchritt) => {
          const w = g.schritte[s];
          return (
            <div key={s} className="flex items-baseline justify-between gap-3 py-2">
              <dt className="min-w-0 text-[13px] text-slate-700">{FUNNEL_SCHRITT_LABEL[s]}</dt>
              <dd className="shrink-0 text-right text-[13px] tabular-nums">
                {w.sitzungen === null ? (
                  <span className="text-slate-500">nicht gemessen</span>
                ) : (
                  <>
                    <span className="font-semibold text-slate-900">{prozent(w.quote) ?? ""}</span>
                    <span className="ml-2 text-[12px] text-slate-500">{anzahl(w.sitzungen)}</span>
                  </>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

function Masse({ g }: { g: SeitenverlaufGeraet }) {
  const p = g.position;
  const f = g.fensterHoehe;
  const tief = (pixel: number | null | undefined): string | null => (pixel === null || pixel === undefined || !f ? null : tiefeText(pixel / f));
  const zeilen: [string, string | null, string | null][] = [
    ["Seite", pixelText(g.seitenHoehe), g.seitenHoehe && f ? `${tiefeText(g.seitenHoehe / f)} lang` : null],
    ["Fenster", g.fensterHoehe ? `${g.fensterBreite ? `${anzahl(g.fensterBreite)} × ` : ""}${anzahl(g.fensterHoehe)} px` : null, "ein Bildschirm"],
    ["Lesetiefe", pixelText(g.tiefeMedian), g.tiefeMedian && f ? `${tiefeText(Math.max(g.tiefeMedian, f) / f)}, Median` : null],
    ...(p
      ? ([
          ["Kaufblock", p.blockOben !== null && p.blockUnten !== null ? `${anzahl(p.blockOben)} bis ${anzahl(p.blockUnten)} px` : pixelText(p.blockOben), p.blockImErstenBildschirm !== null ? `bei ${anteilText(p.blockImErstenBildschirm)} im ersten Bildschirm` : tief(p.blockOben)],
          ["Kaufknopf", pixelText(p.knopfOben), [tief(p.knopfOben) ? `${tief(p.knopfOben)} tief` : null, p.knopfImErstenBildschirm !== null ? `bei ${anteilText(p.knopfImErstenBildschirm)} im ersten Bildschirm` : null].filter(Boolean).join(", ") || null],
        ] as [string, string | null, string | null][])
      : []),
  ];
  return (
    <div className="min-w-0">
      <h3 className="text-[13px] font-semibold text-slate-900">Maße der Seite</h3>
      <p className="text-[12px] text-slate-500">
        Median{p ? ` aus ${anzahl(p.sitzungen)} ${p.sitzungen === 1 ? "Sitzung" : "Sitzungen"} mit Position` : ""}, CSS-Pixel ab Seitenanfang.
      </p>
      <dl className="mt-2 space-y-2">
        {zeilen.map(([name, wert, zusatz]) => (
          <div key={name} className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 text-[13px]">
            <dt className="text-slate-500">{name}</dt>
            <dd className="min-w-0 tabular-nums text-slate-900" title={wert ? undefined : "nicht gemessen"}>
              {wert ?? <span className="text-slate-500">nicht gemessen</span>}
              {wert && zusatz && <span className="block text-[12px] text-slate-500">{zusatz}</span>}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
