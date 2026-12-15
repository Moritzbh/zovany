"use client";

/**
 * Detail eines Creatives im Seitenpanel: Medium groß, Antwort (Ausgaben, CPA, ROAS, DB2), die fünf Scores mit ihren
 * Eingängen gegen den Kontoschnitt, die Wiedergabekurve (Video), alle Anzeigen und der Text.
 */

import { useState } from "react";
import { Kennzahlen, type Kennzahl, tabelle } from "@/components/app/baukasten";
import { DetailPanel } from "@/components/features/werkzeuge/zustaende";
import { int, pct, tag, LEER, type Geld } from "@/components/features/werkzeuge/format";
import { cn } from "@/lib/utils";
import { STUFE_LABEL, type CreativeAnalyse, type CreativeScores, type CreativeZeile, type VideoAnalyseDetail } from "@/types/creatives";
import { VideoAbschnitt } from "./video-abschnitt";
import { IterationsAbschnitt, type IterationsZugang } from "./iteration-abschnitt";
import { Wiedergabekurve } from "./diagramme";
import { SCORE_NAMEN, ScoreZelle } from "./scores";
import { formatName } from "./teile";

const zahl = (x: number | null, stellen = 2) => (x === null ? LEER : x.toFixed(stellen).replace(".", ","));
export const kaeufeText = (n: number) => `${int(n)} ${n === 1 ? "Kauf" : "Käufe"}`;
/** Veränderung in Prozent mit Vorzeichen; gerundet 0 ohne Vorzeichen */
const veraenderung = (v: number | null) => {
  if (v === null) return LEER;
  const p = Math.round(v * 100);
  return p === 0 ? "0 %" : `${p > 0 ? "+" : "−"}${Math.abs(p)} %`;
};
const sek = (x: number | null) => (x === null ? LEER : `${x.toFixed(1).replace(".", ",")} s`);

/** Eingänge je Score mit Wert des Creatives und Kontoschnitt (nach Ausgaben gewichtet). */
function eingaenge(z: CreativeZeile, d: CreativeAnalyse, geld: Geld): Record<keyof CreativeScores, [string, string, string][]> {
  const s = d.schnitt;
  return {
    hook: [["Retention nach 1 s", pct(z.retention1s), pct(s.retention1s)], ["Hook Rate", pct(z.hookRate, 1), pct(s.hookRate, 1)]],
    watch: [["Hold Rate", pct(z.holdRate, 1), pct(s.holdRate, 1)], ["100 % gesehen", pct(z.durchgesehen, 1), pct(s.durchgesehen, 1)], ["Watch Time", sek(z.watchSec), sek(s.watchSec)]],
    click: [["Link-CTR", pct(z.linkCtr, 2), pct(s.linkCtr, 2)], ["Klick je 3-Sek.-View", pct(z.klickJeStopp, 1), pct(s.klickJeStopp, 1)]],
    convert: [["Kauf je Klick", pct(z.kaufJeKlick, 2), pct(s.kaufJeKlick, 2)], ["CPA", geld(z.cpa), geld(s.cpa)]],
    profit: [["DB2 je Euro Ausgaben", z.db2 === null || !z.spend ? LEER : zahl(z.db2 / z.spend), zahl(s.db2JeEuro)]],
  };
}

export function CreativePanel({ zeile, daten, geld, onSchliessen, ladeVideo, iteration }: {
  zeile: CreativeZeile | null;
  daten: CreativeAnalyse;
  geld: Geld;
  onSchliessen: () => void;
  /** Videoanalyse eines Creatives nachladen (Transkript und Szenen stehen nicht in der Tabelle) */
  ladeVideo: (creativeKey: string) => Promise<VideoAnalyseDetail | null>;
  /** Iterations-Brief; fehlt in geteilten Links */
  iteration?: IterationsZugang;
}) {
  // Letzte Zeile halten, damit der Inhalt während der Schließanimation stehen bleibt
  const [gehalten, setGehalten] = useState<CreativeZeile | null>(zeile);
  if (zeile && zeile !== gehalten) setGehalten(zeile);
  const z = zeile ?? gehalten;
  if (!z) return null;

  const vp = z.vorperiode;
  const werte: Kennzahl[] = [
    { label: "Ausgaben", wert: geld(z.spend), zusatz: `${pct(z.spendAnteil)} aller Ausgaben${vp ? `, Vorperiode ${geld(vp.spend)}` : ""}` },
    { label: "CPA", wert: geld(z.cpa), zusatz: `${kaeufeText(z.kaeufe)}${vp ? `, Vorperiode ${geld(vp.cpa)}` : ""}` },
    { label: "ROAS", wert: zahl(z.roas), zusatz: vp ? `Vorperiode ${zahl(vp.roas)}` : "Umsatz laut Meta" },
    ...(daten.mitProfit
      ? [{ label: "DB2", wert: geld(z.db2), ton: z.db2 === null ? undefined : z.db2 >= 0 ? ("gut" as const) : ("schlecht" as const), zusatz: "nach Werbekosten, aus Tagesreports", haupt: true }]
      : []),
  ];
  const ein = eingaenge(z, daten, geld);
  const istVideo = z.format === "video" || z.hookRate !== null;
  // Hook und Watch gibt es nur bei Video, Profit nur mit Tagesreports
  const scoreListe = (Object.keys(SCORE_NAMEN) as (keyof CreativeScores)[]).filter(
    (k) => (k !== "profit" || daten.mitProfit) && ((k !== "hook" && k !== "watch") || istVideo),
  );

  return (
    <DetailPanel
      offen={!!zeile}
      breit
      onSchliessen={onSchliessen}
      titel={z.titel}
      untertitel={`${formatName(z.format)} · ${STUFE_LABEL[z.stufe]} · seit ${tag(z.ersterTag)} · ${geld(z.spendGesamt)} seit Start${z.aktiv ? "" : " · pausiert"}`}
    >
      <div className="grid gap-8 @container lg:grid-cols-[minmax(0,260px)_minmax(0,1fr)]">
        <div>
          {z.videoUrl ? (
            <video id={`video-${z.creativeKey}`} src={z.videoUrl} poster={z.vorschauBild ?? undefined} controls preload="none" playsInline className="w-full rounded-lg bg-slate-100" aria-label={`Video: ${z.titel}`} />
          ) : z.vorschauBild ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={z.vorschauBild} alt={z.titel} className="w-full rounded-lg bg-slate-100 object-contain" />
          ) : (
            <div className="flex aspect-[4/5] items-center justify-center rounded-lg bg-slate-100 text-[13px] text-slate-500">Kein Vorschaubild</div>
          )}
          {z.linkUrl && (
            <a
              href={z.linkUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-3 block truncate rounded-sm text-[12px] text-slate-600 underline underline-offset-4 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            >
              {z.linkUrl.replace(/^https?:\/\//, "").split("?")[0]}
              <span className="sr-only"> (öffnet in neuem Tab)</span>
            </a>
          )}
        </div>

        <div className="min-w-0 space-y-8">
          <Kennzahlen werte={werte} />

          {z.ermuedung && (
            <section aria-label="Ermüdung">
              <h3 className="mb-1 text-[14px] font-semibold text-slate-900">Ermüdung</h3>
              <p className="text-[13px] font-medium text-amber-800">{z.ermuedung.stufe === "deutlich" ? "Ermüdet" : "Beginnt zu ermüden"}</p>
              <p className="mb-2 text-[12px] text-slate-500">Letzte sieben Tage gegen die sieben davor. Zeit für eine neue Hook-Variante oder eine zweite Version.</p>
              <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-[13px] sm:grid-cols-4">
                {(
                  [
                    ["Link-CTR", z.ermuedung.ctrVeraenderung],
                    ["CPC", z.ermuedung.cpcVeraenderung],
                    ["CPM", z.ermuedung.cpmVeraenderung],
                  ] as const
                ).map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-[11.5px] text-slate-500">{k}</dt>
                    <dd className="tabular-nums text-slate-900">{veraenderung(v)}</dd>
                  </div>
                ))}
                <div>
                  <dt className="text-[11.5px] text-slate-500">Ø Tagesfrequenz</dt>
                  <dd className="tabular-nums text-slate-900">{z.ermuedung.frequenz === null ? LEER : z.ermuedung.frequenz.toFixed(1).replace(".", ",")}</dd>
                </div>
              </dl>
            </section>
          )}

          {iteration && (
            <section aria-label="Was als Nächstes">
              <h3 className="mb-2 text-[14px] font-semibold text-slate-900">Was als Nächstes</h3>
              <IterationsAbschnitt creativeKey={z.creativeKey} titel={z.titel} zugang={iteration} />
            </section>
          )}

          <section aria-label="Scores" className="relative">
            <h3 className="mb-1 text-[14px] font-semibold text-slate-900">Scores</h3>
            <p className="mb-3 text-[12px] text-slate-500">
              {z.bewertbar
                ? `Gegen ${z.vergleich === "kampagne" ? `die Creatives der Kampagne „${z.hauptKampagne}“` : "alle Creatives des Kontos (Kampagne zu klein)"}. 50 ist der Durchschnitt.`
                : `Unter ${geld(daten.grenzen.mindestSpend)} Ausgaben im Zeitraum, noch zu wenig für Scores.`}
            </p>
            <table className={tabelle.tabelle}>
              <thead className={tabelle.kopf}>
                <tr>
                  <th scope="col" className={tabelle.th}>Score</th>
                  <th scope="col" className={tabelle.thZahl}>Wert</th>
                  <th scope="col" className={tabelle.th}>Eingang</th>
                  <th scope="col" className={tabelle.thZahl}>Creative</th>
                  <th scope="col" className={tabelle.thZahl}>Konto</th>
                </tr>
              </thead>
              <tbody>
                {scoreListe.map((k) =>
                  ein[k].map(([name, wert, konto], i) => (
                    <tr key={`${k}-${name}`} className={cn(i === ein[k].length - 1 && "border-b border-slate-100")}>
                      {i === 0 && (
                        <>
                          <th scope="row" rowSpan={ein[k].length} className={cn(tabelle.td, "align-top font-medium text-slate-900")}>{SCORE_NAMEN[k].name}</th>
                          <td rowSpan={ein[k].length} className={cn(tabelle.tdZahl, "align-top")}><ScoreZelle wert={z.scores[k]} /></td>
                        </>
                      )}
                      <td className="py-1.5 pr-4 text-slate-600">{name}</td>
                      <td className="py-1.5 pr-4 text-right tabular-nums text-slate-900">{wert}</td>
                      <td className="py-1.5 pr-4 text-right tabular-nums text-slate-500">{konto}</td>
                    </tr>
                  )),
                )}
              </tbody>
            </table>
          </section>

          {z.creativeKey.startsWith("v:") && (
            <section aria-label="Im Video" className="@container">
              <h3 className="mb-3 text-[14px] font-semibold text-slate-900">Im Video</h3>
              <VideoAbschnitt creativeKey={z.creativeKey} videoId={`video-${z.creativeKey}`} hatVideo={!!z.videoUrl} lade={ladeVideo} />
            </section>
          )}

          {z.kurve && z.kurve.length > 1 && (
            <section aria-label="Wiedergabekurve">
              <h3 className="mb-2 text-[14px] font-semibold text-slate-900">Wiedergabekurve</h3>
              <Wiedergabekurve kurve={z.kurve} vergleich={daten.schnitt.kurve} />
            </section>
          )}

          <section aria-label="Anzeigen" className="relative overflow-x-auto">
            <h3 className="mb-2 text-[14px] font-semibold text-slate-900">
              {z.anzeigen.length} {z.anzeigen.length === 1 ? "Anzeige" : "Anzeigen"} mit diesem Creative
            </h3>
            <table className={tabelle.tabelle}>
              <thead className={tabelle.kopf}>
                <tr>
                  <th scope="col" className={tabelle.th}>Anzeige</th>
                  <th scope="col" className={tabelle.th}>Kampagne</th>
                  <th scope="col" className={tabelle.thZahl}>Ausgaben</th>
                </tr>
              </thead>
              <tbody>
                {z.anzeigen.map((a) => (
                  <tr key={a.adId} className={tabelle.zeile}>
                    <td className={cn(tabelle.td, "max-w-[260px] break-words")}>{a.name}</td>
                    <td className={cn(tabelle.td, "max-w-[220px] break-words text-slate-500")}>{a.kampagne}</td>
                    <td className={tabelle.tdZahl}>{geld(a.spend)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {z.text && (
            <section aria-label="Text der Anzeige">
              <h3 className="mb-2 text-[14px] font-semibold text-slate-900">Text</h3>
              <p className="max-w-[68ch] whitespace-pre-line text-[13px] leading-relaxed text-slate-700">{z.text}</p>
            </section>
          )}
        </div>
      </div>
    </DetailPanel>
  );
}
