"use client";

import Link from "next/link";

/**
 * SEITEN-FUNNEL · Abschnitt im Reiter Liste.
 *
 * Absicht: Du willst je Kampagne, Ad Set und Anzeige sehen, wie weit die Besucher auf der Seite kommen, und in der
 * Lesung entscheiden, ob die Seite oder die Anzeige repariert wird. Einzelne Klicks, Heatmap und Aufnahmen öffnest du
 * direkt in PostHog.
 *
 * Oben die Summe als Balken je Schritt mit dem größten Abbruch, daneben Sitzungen je Tag gegen die Mindestmenge.
 * Darunter der Baum Kampagne, Ad Set, Anzeige (oder je Zielseite) als Tabelle, aufklappbar, Hinweise an der Zeile.
 * Blended steht nur als Summe da, nie gegen einzelne Zeilen gestellt.
 */

import { Fragment, useMemo, useState } from "react";
import { AlertTriangle, ChevronRight, ChevronsDownUp, ChevronsUpDown, Loader2, PlugZap, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { FUNNEL_SCHRITT_LABEL, ohneKaufknopf, quoteWert, schrittWert, type FunnelZeile, type PosthogVerbindungAnsicht, type SeitenFunnelAnsicht, type SeitenKennzahlen, type SeitenSignal } from "@/types/seiten-funnel";
import { Abschnitt, Pill } from "../bausteine";
import { spanne, tag, zeitpunkt } from "../format";
import {
  QUOTEN_SCHRITTE,
  SIGNAL_SCHRITT,
  URSACHE_LABEL,
  anzahl,
  belegText,
  importAnstossen,
  kundeNeuLaden,
  ohneZustimmungAnteil,
  posthogTrennen,
  prozent,
  scrollTiefe,
  sekunden,
  signaleJeZeile,
  sitzungenJeTag,
  tagVerschieben,
  useSeitenFunnel,
  zeilenSchluessel,
  type QuotenSchritt,
} from "./daten";
import { OHNE_KAUFKNOPF_TEXT, BALKEN, FunnelBalken, PosthogLinks, SCHRITT_KURZ, SchwelleVermerk, SignalText } from "./teile";

type Sicht = "kampagnen" | "zielseiten";
const SICHTEN: readonly (readonly [Sicht, string])[] = [
  ["kampagnen", "je Kampagne"],
  ["zielseiten", "je Zielseite"],
];

export function SeitenFunnelAbschnitt({
  clientId,
  kunde,
  von,
  bis,
  onAnzeige,
}: {
  clientId: string;
  kunde: string;
  von: string;
  bis: string;
  /** Anzeige in der Detailansicht öffnen (Meta-Anzeigen-ID); fehlt, wenn die Anzeige nicht im Board steht */
  onAnzeige?: (adId: string) => boolean;
}) {
  const f = useSeitenFunnel(clientId, von, bis);
  const [sicht, setSicht] = useState<Sicht>("kampagnen");
  const [importLaeuft, setImportLaeuft] = useState(false);
  const d = f.daten;
  const v = d?.verbindung ?? null;
  // Je Zielseite fehlt der Rahmen darüber: dort steht an der Anzeige ihr Ad Set
  const adsetJeAnzeige = useMemo(() => {
    const m = new Map<string, string>();
    for (const k of d?.baum ?? []) for (const s of k.kinder) for (const a of s.kinder) if (a.ebene === "anzeige" && s.ebene === "adset") m.set(a.key, s.name);
    return m;
  }, [d]);

  async function importieren() {
    setImportLaeuft(true);
    try {
      await importAnstossen(clientId, von, bis);
      await kundeNeuLaden(clientId);
      toast.success("Sitzungen aus PostHog importiert");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Import fehlgeschlagen.");
      void kundeNeuLaden(clientId);
    } finally {
      setImportLaeuft(false);
    }
  }

  return (
    <Abschnitt
      id="seiten-funnel"
      titel="Seiten-Funnel"
      aufklappbar
      kurz={!d ? (f.fehler ? "nicht geladen" : "lädt …") : v?.verbunden ? "wie weit Besucher je Anzeige kommen (PostHog)" : "PostHog nicht verbunden"}
      beschreibung={<>Wie weit die Besucher je Anzeige auf der Seite kommen, {spanne(von, bis)}. Klicks, Heatmap und Aufnahmen öffnest du in PostHog.</>}
      aktionen={
        v?.verbunden ? (
          <>
            <div role="radiogroup" aria-label="Seiten-Funnel gliedern" className="flex rounded-lg bg-slate-100 p-1">
              {SICHTEN.map(([s, l]) => (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={sicht === s}
                  onClick={() => setSicht(s)}
                  className={cn(
                    "min-h-9 rounded-md px-3 text-[13px] font-medium text-slate-600 transition-colors hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 sm:min-h-7",
                    sicht === s && "bg-white text-slate-900 shadow-sm"
                  )}
                >
                  {l}
                </button>
              ))}
            </div>
            <Button variant="outline" size="sm" className="h-9" onClick={() => void importieren()} disabled={importLaeuft}>
              {importLaeuft ? <Loader2 className="animate-spin" /> : <RefreshCw />} {importLaeuft ? "Importiert …" : "Neu importieren"}
            </Button>
          </>
        ) : undefined
      }
    >
      {!d ? (
        f.fehler ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            <AlertTriangle className="size-4 shrink-0" aria-hidden /> <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{f.fehler}</span>
            <Button size="sm" variant="outline" onClick={() => void f.neuLaden()}>
              Neu laden
            </Button>
          </div>
        ) : (
          <p className="flex items-center gap-2 text-sm text-muted-foreground" aria-live="polite">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Lade den Seiten-Funnel …
          </p>
        )
      ) : !v?.verbunden ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-8 text-center">
          <PlugZap className="mx-auto size-6 text-slate-400" aria-hidden />
          <h3 className="mt-3 font-semibold text-slate-900">PostHog ist für {kunde} nicht verbunden</h3>
          <p className="mx-auto mt-1 max-w-[58ch] text-sm text-muted-foreground">
            Verbinde das PostHog-Projekt des Shops. Danach steht hier je Anzeige, wie viele Besucher den Kaufblock sehen, den Kaufknopf im Bild haben, ihn klicken, in den Warenkorb legen und den Checkout starten.
          </p>
          {/* Eine Sache, ein Ort: PostHog wird in den Brand-Einstellungen verbunden */}
          <Link
            href="/brand#verbindungen"
            className="mt-4 inline-flex h-9 items-center gap-2 rounded-lg bg-slate-900 px-3.5 text-sm font-medium text-white hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
          >
            <PlugZap className="size-4" aria-hidden /> In den Brand-Einstellungen verbinden
          </Link>
        </div>
      ) : (
        <div className={cn("space-y-4 transition-opacity motion-reduce:transition-none", f.laedt && "opacity-60")} aria-busy={f.laedt || undefined}>
          {v.importFehler && (
            <p role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span className="min-w-0 [overflow-wrap:anywhere]">Letzter Import fehlgeschlagen: {v.importFehler.replace(/[.\s]+$/, "")}. Die Zahlen sind vom letzten erfolgreichen Import.</span>
            </p>
          )}
          {f.fehler && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">
              {f.fehler}
            </p>
          )}
          {d.summe.sitzungen === 0 && d.baum.length === 0 && d.zielseiten.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-8 text-center">
              <h3 className="font-semibold text-slate-900">Noch keine Sitzungen im Zeitraum</h3>
              <p className="mx-auto mt-1 max-w-[58ch] text-sm text-muted-foreground">
                {v.letzterImport ? `Zuletzt importiert am ${zeitpunkt(v.letzterImport)}.` : "Noch nie importiert."} Der Import liest die Sitzungen aus PostHog und ordnet sie über utm_content den Anzeigen zu.
              </p>
              <Button className="mt-4" onClick={() => void importieren()} disabled={importLaeuft}>
                {importLaeuft ? <Loader2 className="animate-spin" /> : <RefreshCw />} {importLaeuft ? "Importiert …" : "Jetzt importieren"}
              </Button>
            </div>
          ) : (
            <>
              {!d.summe.genug && <SchwelleVermerk schwelle={d.schwelleSitzungenJeTag} jeTag={sitzungenJeTag(d)} />}
              <SummeFeld d={d} />
              <FunnelTabelle
                key={sicht}
                sicht={sicht}
                zeilen={sicht === "kampagnen" ? d.baum : d.zielseiten}
                summe={d.summe}
                ohneAnzeige={d.ohneAnzeige}
                signale={d.signale}
                adsetJeAnzeige={sicht === "zielseiten" ? adsetJeAnzeige : undefined}
                onAnzeige={onAnzeige}
              />
            </>
          )}
          <VerbindungZeile v={v} clientId={clientId} kunde={kunde} onAendern={() => window.location.assign("/brand#verbindungen")} />
        </div>
      )}
    </Abschnitt>
  );
}

// ─────────────── Summe ───────────────

function SummeFeld({ d }: { d: SeitenFunnelAnsicht }) {
  const s = d.summe;
  const jeTag = sitzungenJeTag(d);
  const ohne = ohneZustimmungAnteil(s);
  const werte: [string, string | null][] = [
    ["Sitzungen", anzahl(s.sitzungen)],
    ["Im Mittel am Tag", anzahl(jeTag)],
    ["Absprung", prozent(s.absprung)],
    ["Scrolltiefe, Median", scrollTiefe(s.scrollMedian)],
    ["Dauer, Median", sekunden(s.dauerMedian)],
    ["Ohne Zustimmung", ohne === null ? null : `${prozent(ohne)} (${anzahl(s.ohneZustimmung)})`],
  ];
  return (
    <div className="grid gap-x-8 gap-y-6 rounded-xl border bg-white p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h3 className="text-sm font-semibold text-slate-900">Summe aller Sitzungen</h3>
          <PosthogLinks links={s.links} was="aller Seiten" />
        </div>
        <FunnelBalken k={s} />
      </div>
      <div className="min-w-0 space-y-4 lg:border-l lg:pl-8">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5">
          {werte.map(([l, w]) => (
            <div key={l} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{l}</dt>
              <dd className={cn("text-sm font-semibold tabular-nums text-slate-900", !w && "font-normal text-muted-foreground")}>{w ?? "nicht gemessen"}</dd>
            </div>
          ))}
        </dl>
        <TageStreifen d={d} />
      </div>
    </div>
  );
}

/** Sitzungen je Tag als schmale Säulen gegen die Mindestmenge (Linie). Tage ohne Daten bleiben ohne Säule. */
function TageStreifen({ d }: { d: SeitenFunnelAnsicht }) {
  const tage: string[] = [];
  for (let t = d.zeitraum.von; t <= d.zeitraum.bis && tage.length < 400; t = tagVerschieben(t, 1)) tage.push(t);
  if (!tage.length) return null;
  const jeTag = new Map(d.tage.map((x) => [x.tag, x.sitzungen]));
  const schwelle = d.schwelleSitzungenJeTag;
  const max = Math.max(schwelle * 1.25, ...d.tage.map((x) => x.sitzungen));
  const B = 320;
  const H = 72;
  const luecke = tage.length > 40 ? 1 : 2;
  const breite = (B - luecke * (tage.length - 1)) / tage.length;
  const y = (w: number) => H - (w / max) * H;
  const darueber = d.tage.filter((x) => x.sitzungen >= schwelle).length;
  return (
    <figure className="min-w-0">
      <figcaption className="mb-1.5 flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
        <span>Sitzungen je Tag</span>
        <span className="tabular-nums">
          {darueber} von {tage.length} Tagen ab {anzahl(schwelle)}
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${B} ${H + 1}`} preserveAspectRatio="none" className="block h-[73px] w-full" role="img" aria-label={`Sitzungen je Tag, ${darueber} von ${tage.length} Tagen erreichen ${schwelle}`}>
        {tage.map((t, i) => {
          const w = jeTag.get(t);
          if (w === undefined || w <= 0) return null;
          const oben = y(w);
          return (
            <rect key={t} x={i * (breite + luecke)} y={oben} width={Math.max(breite, 1)} height={H - oben} style={{ fill: BALKEN }} opacity={w >= schwelle ? 1 : 0.45}>
              <title>{`${tag(t)}: ${anzahl(w)} Sitzungen`}</title>
            </rect>
          );
        })}
        <line x1={0} x2={B} y1={y(schwelle)} y2={y(schwelle)} style={{ stroke: "var(--color-slate-900)" }} strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <line x1={0} x2={B} y1={H + 0.5} y2={H + 0.5} style={{ stroke: "var(--color-slate-300)" }} strokeWidth={1} vectorEffect="non-scaling-stroke" />
      </svg>
      <p className="mt-1 flex justify-between text-[11px] tabular-nums text-muted-foreground">
        <span>{tag(tage[0])?.slice(0, 6)}</span>
        <span>Linie: {anzahl(schwelle)} am Tag</span>
        <span>{tag(tage[tage.length - 1])?.slice(0, 6)}</span>
      </p>
    </figure>
  );
}

// ─────────────── Tabelle ───────────────

interface SichtbareZeile {
  z: FunnelZeile;
  tiefe: number;
  id: string;
}

function mitNachfahren(zeilen: FunnelZeile[], fn: (z: FunnelZeile, tiefe: number) => void, tiefe = 0) {
  for (const z of zeilen) {
    fn(z, tiefe);
    mitNachfahren(z.kinder, fn, tiefe + 1);
  }
}

/** Standard: Kampagnen offen (Ad Sets sichtbar), dazu alles, was zu einem Hinweis führt */
function standardOffen(zeilen: FunnelZeile[], sicht: Sicht, signale: Map<string, SeitenSignal[]>): Set<string> {
  const offen = new Set<string>();
  const pfad: string[] = [];
  const gehe = (l: FunnelZeile[]) => {
    for (const z of l) {
      const id = zeilenSchluessel(z.ebene, z.key);
      if (sicht === "kampagnen" && z.ebene === "kampagne" && z.kinder.length) offen.add(id);
      if (signale.has(id)) for (const p of pfad) offen.add(p);
      pfad.push(id);
      gehe(z.kinder);
      pfad.pop();
    }
  };
  gehe(zeilen);
  return offen;
}

const EBENE_TEXT: Partial<Record<FunnelZeile["ebene"], string>> = { kampagne: "Kampagne", adset: "Ad Set", anzeige: "Anzeige", zielseite: "Zielseite" };

function FunnelTabelle({
  sicht,
  zeilen,
  summe,
  ohneAnzeige,
  signale,
  adsetJeAnzeige,
  onAnzeige,
}: {
  sicht: Sicht;
  zeilen: FunnelZeile[];
  summe: FunnelZeile;
  ohneAnzeige: FunnelZeile | null;
  signale: SeitenSignal[];
  adsetJeAnzeige?: Map<string, string>;
  onAnzeige?: (adId: string) => boolean;
}) {
  const jeZeile = useMemo(() => signaleJeZeile(signale), [signale]);
  const [offen, setOffen] = useState<Set<string>>(() => standardOffen(zeilen, sicht, jeZeile));
  const [belege, setBelege] = useState<Set<string>>(new Set());
  const aufklappbar = useMemo(() => {
    const ids: string[] = [];
    mitNachfahren(zeilen, (z) => z.kinder.length && ids.push(zeilenSchluessel(z.ebene, z.key)));
    return ids;
  }, [zeilen]);
  const allesOffen = aufklappbar.length > 0 && aufklappbar.every((id) => offen.has(id));

  const sichtbar: SichtbareZeile[] = [];
  const sammeln = (l: FunnelZeile[], tiefe: number) => {
    for (const z of l) {
      const id = zeilenSchluessel(z.ebene, z.key);
      sichtbar.push({ z, tiefe, id });
      if (offen.has(id)) sammeln(z.kinder, tiefe + 1);
    }
  };
  sammeln(zeilen, 0);

  const umschalten = (setzer: typeof setOffen, id: string) =>
    setzer((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const kaufGemessen = schrittWert(summe, "kauf") !== null;
  const spalten = 2 + QUOTEN_SCHRITTE.length + 4;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">Quote je Besuch einer Seite mit Kaufknopf, darunter die Sitzungen. Leer heißt nicht gemessen.</p>
        {aufklappbar.length > 0 && (
          <Button type="button" variant="ghost" size="sm" className="h-9 sm:h-8" onClick={() => setOffen(allesOffen ? new Set() : new Set(aufklappbar))}>
            {allesOffen ? <ChevronsDownUp /> : <ChevronsUpDown />} {allesOffen ? "Alle zuklappen" : "Alle aufklappen"}
          </Button>
        )}
      </div>
      <div role="region" aria-label={`Seiten-Funnel ${sicht === "kampagnen" ? "je Kampagne, Ad Set und Anzeige" : "je Zielseite"}`} tabIndex={0} className="relative overflow-x-auto rounded-xl border bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300">
        <table className="w-full min-w-[1180px] border-separate border-spacing-0 text-sm tabular-nums">
          <thead>
            <tr className="[&>th]:border-b [&>th]:bg-slate-50 [&>th]:px-3 [&>th]:py-2 [&>th]:text-left [&>th]:text-xs [&>th]:font-medium [&>th]:text-slate-600">
              <th scope="col" className="sticky left-0 z-20 w-[12rem] min-w-[12rem] sm:w-[20rem] sm:min-w-[20rem]">
                {sicht === "kampagnen" ? "Kampagne, Ad Set, Anzeige" : "Zielseite, Anzeige"}
              </th>
              <th scope="col" className="text-right">
                Sitzungen
              </th>
              {QUOTEN_SCHRITTE.map((s) => (
                <th key={s} scope="col" className="text-right" title={FUNNEL_SCHRITT_LABEL[s]}>
                  {SCHRITT_KURZ[s]}
                  {s === "kauf" && !kaufGemessen && <span className="block font-normal text-slate-500">nicht gemessen</span>}
                </th>
              ))}
              <th scope="col" className="text-right">
                Absprung
              </th>
              <th scope="col" className="text-right" title="Median der größten Scrolltiefe auf der Einstiegsseite">
                Scrolltiefe
              </th>
              <th scope="col" className="text-right" title="Anteil der Sitzungen ohne Zustimmung im Banner (cookieless gezählt)">
                Ohne Zust.
              </th>
              <th scope="col">PostHog</th>
            </tr>
          </thead>
          <tbody>
            {sichtbar.length === 0 && (
              <tr>
                <td colSpan={spalten} className="px-3 py-6 text-center text-sm text-muted-foreground">
                  {sicht === "kampagnen" ? "Keine Sitzung ließ sich einer Anzeige zuordnen." : "Keine Zielseite mit Sitzungen."}
                </td>
              </tr>
            )}
            {sichtbar.map(({ z, tiefe, id }) => {
              const hinweise = jeZeile.get(id) ?? [];
              const belegOffen = belege.has(id);
              return (
                <Fragment key={id}>
                  <Zeile
                    z={z}
                    tiefe={tiefe}
                    offen={offen.has(id)}
                    onUmschalten={z.kinder.length ? () => umschalten(setOffen, id) : undefined}
                    hinweise={hinweise}
                    belegOffen={belegOffen}
                    onBeleg={hinweise.length ? () => umschalten(setBelege, id) : undefined}
                    adset={z.ebene === "anzeige" ? adsetJeAnzeige?.get(z.key) : undefined}
                    onAnzeige={onAnzeige}
                  />
                  {belegOffen && hinweise.length > 0 && (
                    <tr>
                      <td colSpan={spalten} className="border-b bg-orange-50 px-3 py-2.5 [--einzug:12px] sm:[--einzug:20px]" style={{ paddingLeft: `calc(40px + ${tiefe} * var(--einzug))` }}>
                        <div className="max-w-[80ch] space-y-2">
                          {hinweise.map((s, i) => (
                            <SignalText key={i} s={s} />
                          ))}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {ohneAnzeige && <Zeile z={ohneAnzeige} tiefe={0} leise />}
          </tbody>
          <tfoot>
            <Zeile z={summe} tiefe={0} summe />
          </tfoot>
        </table>
      </div>
    </div>
  );
}

function Zelle({ children, className, title }: { children?: React.ReactNode; className?: string; title?: string }) {
  return (
    <td title={title} className={cn("border-b px-3 py-2 text-right align-top", className)}>
      {children}
    </td>
  );
}

/** Quote je Besuch einer Seite mit Kaufknopf, darunter die Sitzungen; leer, wenn nicht gemessen */
function QuoteZelle({ k, s, markiert }: { k: SeitenKennzahlen; s: QuotenSchritt; markiert: boolean }) {
  const wert = schrittWert(k, s);
  if (wert === null)
    return (
      <Zelle>
        <span className="sr-only">nicht gemessen</span>
      </Zelle>
    );
  return (
    <Zelle className={cn(markiert && "bg-orange-50")} title={markiert ? "Hier liegt der Hinweis" : undefined}>
      <span className={cn("block font-medium text-slate-900", markiert && "underline decoration-orange-400 decoration-2 underline-offset-4")}>{prozent(quoteWert(k, s)) ?? ""}</span>
      <span className="block text-xs text-slate-600">{anzahl(wert)}</span>
    </Zelle>
  );
}

function Zeile({
  z,
  tiefe,
  offen = false,
  onUmschalten,
  hinweise = [],
  belegOffen = false,
  onBeleg,
  adset,
  onAnzeige,
  summe = false,
  leise = false,
}: {
  z: FunnelZeile;
  /** Ad Set der Anzeige, nur je Zielseite */
  adset?: string;
  tiefe: number;
  offen?: boolean;
  onUmschalten?: () => void;
  hinweise?: SeitenSignal[];
  belegOffen?: boolean;
  onBeleg?: () => void;
  onAnzeige?: (adId: string) => boolean;
  summe?: boolean;
  leise?: boolean;
}) {
  const markiert = new Set(hinweise.map((h) => SIGNAL_SCHRITT[h.art]));
  const ohne = ohneZustimmungAnteil(z);
  const hintergrund = summe ? "bg-slate-100" : z.ebene === "kampagne" || z.ebene === "zielseite" ? "bg-slate-50" : "bg-white";
  const name =
    summe ? "Summe" : leise ? "Ohne Anzeige" : z.name || z.kennung || "ohne Namen";
  const oeffnen = z.ebene === "anzeige" && onAnzeige ? () => onAnzeige(z.key) || toast.info("Diese Anzeige steht nicht im Board.") : undefined;
  return (
    <tr className={cn(hintergrund, leise && "text-slate-500", summe && "font-semibold")}>
      <th scope="row" className={cn("sticky left-0 z-10 w-[12rem] max-w-[12rem] border-b px-3 py-2 text-left align-top font-normal [--einzug:12px] sm:w-[20rem] sm:max-w-[20rem] sm:[--einzug:20px]", hintergrund)} style={{ paddingLeft: `calc(12px + ${tiefe} * var(--einzug))` }}>
        <div className="flex min-w-0 items-start gap-1">
          {onUmschalten ? (
            <button
              type="button"
              aria-expanded={offen}
              aria-label={`${name} ${offen ? "zuklappen" : "aufklappen"}`}
              onClick={onUmschalten}
              className="-my-1 inline-flex size-8 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-200/60 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            >
              <ChevronRight className={cn("size-4 transition-transform motion-reduce:transition-none", offen && "rotate-90")} aria-hidden />
            </button>
          ) : (
            <span className="inline-block w-8 shrink-0" aria-hidden />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              {oeffnen ? (
                <button type="button" onClick={oeffnen} title={name} className="min-w-0 truncate text-left text-slate-900 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400">
                  {name}
                </button>
              ) : (
                <span title={name} className={cn("min-w-0 truncate text-slate-900", (z.ebene === "kampagne" || z.ebene === "zielseite" || summe) && "font-semibold", z.ebene === "adset" && "font-medium", leise && "text-slate-600")}>
                  {name}
                </span>
              )}
              {z.status && z.status !== "live" && (
                <Pill ton={z.status === "pausiert" ? "neutral" : "leise"} className="px-1.5 text-[11px]">
                  {z.status === "pausiert" ? "pausiert" : "beendet"}
                </Pill>
              )}
              {z.ebene === "zielseite" && !z.genug && (
                <Pill ton="plan" punkt={false} className="px-1.5 text-[11px]">
                  nicht belastbar
                </Pill>
              )}
              {onBeleg && (
                <button
                  type="button"
                  aria-expanded={belegOffen}
                  onClick={onBeleg}
                  title={hinweise.map((h) => `${h.text} Beleg: ${belegText(h)}`).join("\n")}
                  className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full border border-orange-600/30 bg-orange-50 px-2 text-[11px] font-medium text-orange-900 hover:bg-orange-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300"
                >
                  <AlertTriangle className="size-3" aria-hidden />
                  Hinweis {[...new Set(hinweise.map((h) => URSACHE_LABEL[h.ursache]))].join(", ")}
                </button>
              )}
            </div>
            {!summe && (
              <p className="mt-0.5 truncate text-xs text-slate-500">
                {leise ? "organisch, direkt, Mail" : EBENE_TEXT[z.ebene]}
                {z.ebene === "anzeige" && z.kennung && z.kennung !== z.name ? `, ${z.kennung}` : ""}
                {adset ? `, ${adset}` : ""}
              </p>
            )}
          </div>
        </div>
      </th>
      <Zelle>
        <span className="font-medium text-slate-900">{anzahl(z.sitzungen)}</span>
      </Zelle>
      {ohneKaufknopf(z) ? (
        <td colSpan={QUOTEN_SCHRITTE.length} className="border-b px-3 py-2 text-left align-top text-xs text-slate-600">
          {OHNE_KAUFKNOPF_TEXT}
        </td>
      ) : (
        QUOTEN_SCHRITTE.map((s) => <QuoteZelle key={s} k={z} s={s} markiert={markiert.has(s)} />)
      )}
      <Zelle>{prozent(z.absprung) ?? <span className="sr-only">nicht gemessen</span>}</Zelle>
      <Zelle>{scrollTiefe(z.scrollMedian) ?? <span className="sr-only">nicht gemessen</span>}</Zelle>
      <Zelle title={`${anzahl(z.ohneZustimmung)} Sitzungen ohne Zustimmung`}>{prozent(ohne) ?? ""}</Zelle>
      <td className="border-b px-2 py-1.5 align-top">
        <PosthogLinks links={z.links} was={summe ? "aller Seiten" : name} className="flex-nowrap whitespace-nowrap" />
      </td>
    </tr>
  );
}

// ─────────────── Verbindung ───────────────

function VerbindungZeile({ v, clientId, kunde, onAendern }: { v: PosthogVerbindungAnsicht; clientId: string; kunde: string; onAendern: () => void }) {
  const [fragen, setFragen] = useState(false);
  const [laeuft, setLaeuft] = useState(false);

  async function trennen() {
    setLaeuft(true);
    try {
      await posthogTrennen(clientId);
      toast.success(`PostHog für ${kunde} getrennt`);
      await kundeNeuLaden(clientId);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Verbindung konnte nicht getrennt werden.");
    } finally {
      setLaeuft(false);
      setFragen(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
      <span>
        PostHog {v.region?.toUpperCase() ?? ""}
        {v.projektId ? `, Projekt ${v.projektId}` : ""}
        {v.letzterImport ? `, zuletzt importiert am ${zeitpunkt(v.letzterImport)}` : ", noch nie importiert"}
      </span>
      {fragen ? (
        <span role="group" aria-label="PostHog trennen?" className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2 py-1">
          <span className="text-red-800">PostHog-Verbindung trennen?</span>
          <Button type="button" size="xs" variant="destructive" className="h-8 border-red-300 bg-white sm:h-6" disabled={laeuft} onClick={() => void trennen()}>
            {laeuft && <Loader2 className="animate-spin" />} Trennen
          </Button>
          <Button type="button" size="xs" variant="ghost" className="h-8 sm:h-6" onClick={() => setFragen(false)}>
            Behalten
          </Button>
        </span>
      ) : (
        <span className="inline-flex gap-1">
          <Button type="button" variant="ghost" size="xs" className="h-9 sm:h-7" onClick={onAendern}>
            Verbindung ändern
          </Button>
          <Button type="button" variant="ghost" size="xs" className="h-9 sm:h-7" onClick={() => setFragen(true)}>
            Trennen
          </Button>
        </span>
      )}
    </div>
  );
}
