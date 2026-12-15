"use client";

/**
 * KAMPAGNEN-BOARD · Struktur: Kampagne → Ad Set → Anzeigen, rechts daneben der Funnel des Ad Sets.
 *
 * Absicht: Der Media Buyer will die Kampagnenstruktur so lesen, wie sie im Konto steht, und jede Anzeige mit Hook,
 * Sales Letter und Zielseite beurteilen. Eine Kampagne ist ein Abschnitt (keine Karte), ein Ad Set eine Zeile darin,
 * Karten gibt es nur für die Anzeigen selbst. Klick auf eine Anzeige öffnet die Detailansicht mit dem ganzen Text,
 * Klick auf den Funnel die Schritte in groß.
 */

import { createContext, useContext, useState } from "react";
import { ArrowRight, ChevronDown, Loader2, ChevronRight, ImageOff, MessageSquare, MousePointerClick, Pencil, Play, Plus, ShoppingBag, Target, TrendingUp, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { AdSetAnsicht, BoardStatus, FunnelAnsicht, KampagneAnsicht, Zahlen } from "@/types/kampagnen-board";
import { BUCKET_LABEL, STATUS_LABEL, geld, geldKurz, spanne } from "../format";
import { eintragKeys, funnelFuer } from "../funnel";
import { useBoard } from "../kontext";
import { creativeVertreter, einzelEintraege, eintragSchluessel, kennungOhneName, zeilenBauen, zitat, type AnzeigeEintrag, type RahmenZeile } from "../whiteboard/eintraege";
import { useWb } from "../whiteboard/teile";
import { TEST_NAME, TestBlock, TestJeAnzeige, useTestFuer } from "./test-block";
import { erkenneTests, testJeAnzeige } from "./tests";
import { NACH_DEM_KAUF, anzahlAnzeigen, vorZeit, zielArt, type StrukturReiter } from "./auswahl";
import { addiere, laufzeitTage, seitenText, wertVon, type Basis, type Gruppe, type Wert } from "./ordnen";

// ─────────────── Kontext der Struktur ───────────────

export interface StrukturKontextWert {
  reiter: StrukturReiter;
  /** Funnels (Schlüssel), deren Durchlauf gerade läuft */
  pruefend: ReadonlySet<string>;
  /** Detailansicht öffnen; `liste` bestimmt, wodurch die Pfeile blättern */
  oeffnen: (e: AnzeigeEintrag, liste: AnzeigeEintrag[]) => void;
  funnelOeffnen: (f: FunnelAnsicht) => void;
  /** Nur im Reiter Geplant: Creative aus der Freigabe in ein Ad Set des Plans (Plan-ID) legen */
  ablegen?: (creativeId: string, adsetPlanId: string) => void;
  /** Nur im Reiter Geplant: Plan bearbeiten */
  kampagneBearbeiten?: (kampagnePlanId: string) => void;
  adsetNeu?: (kampagnePlanId: string) => void;
  adsetBearbeiten?: (kampagnePlanId: string, adsetPlanId: string) => void;
  anzeigeNeu?: (adsetPlanId: string) => void;
  /** Mehr als eine Facebook-Seite im Board: Karten nennen ihren Absender */
  seitenZeigen?: boolean;
  /** Rang je Anzeige (Schlüssel der Anzeige → Top-Prozent nach Spend über die Laufzeit) */
  rang?: ReadonlyMap<string, number>;
}

const Kontext = createContext<StrukturKontextWert | null>(null);
export const StrukturKontext = Kontext.Provider;

function useStruktur(): StrukturKontextWert {
  const k = useContext(Kontext);
  if (!k) throw new Error("useStruktur nur innerhalb von <StrukturKontext>");
  return k;
}

/** Datenformat beim Ziehen eines Creatives aus der Freigabe */
export const ZIEH_TYP = "application/x-zovany-creative";

// ─────────────── Kleinteile ───────────────

const PUNKT: Record<BoardStatus, string> = {
  live: "bg-emerald-600",
  geplant: "bg-amber-500",
  entwurf: "border border-dashed border-slate-500 bg-transparent",
  pausiert: "bg-slate-400",
  archiviert: "bg-slate-300",
};

export function StatusPunkt({ status, mitText = false }: { status: BoardStatus; mitText?: boolean }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 text-xs text-slate-600">
      <span aria-hidden className={cn("size-2 rounded-full", PUNKT[status])} />
      <span className={cn(!mitText && "sr-only")}>{STATUS_LABEL[status]}</span>
    </span>
  );
}

function Daten({ teile }: { teile: (string | null | false | undefined)[] }) {
  const t = teile.filter((x): x is string => !!x);
  if (!t.length) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
      {t.map((x, i) => (
        <span key={i} className="inline-flex items-center gap-2">
          {i > 0 && <span aria-hidden className="text-slate-300">·</span>}
          {x}
        </span>
      ))}
    </p>
  );
}

function Vorschau({ url, alt, className }: { url: string | null; alt: string; className?: string }) {
  const [kaputt, setKaputt] = useState(false);
  if (!url || kaputt)
    return (
      <div className={cn("flex items-center justify-center bg-slate-100 text-slate-400", className)}>
        <ImageOff className="size-4" aria-label={url ? "Bild nicht erreichbar" : "kein Bild"} />
      </div>
    );
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt} loading="lazy" draggable={false} onError={() => setKaputt(true)} className={cn("bg-slate-100 object-cover", className)} />;
}

// ─────────────── Zahlen ───────────────

/** Summe mehrerer Zahlen (ABO-Sammelkarte, Ad-Set-Gruppe); null, wenn keine dabei ist */
function summe(liste: (Zahlen | null)[]): Wert | null {
  const da = liste.filter((z): z is Zahlen => !!z);
  if (!da.length) return null;
  return addiere(da.map((z) => ({ spend: z.spend, kaeufe: z.kaeufeKlick, umsatz: z.umsatzKlick, impressions: z.impressions, klicks: z.linkClicks, cpa: null })));
}

const ZAHL = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2, minimumFractionDigits: 2 });
const PROZENT = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2, minimumFractionDigits: 1 });

/** CPA gegen den Ziel-CPA: gut, schlecht oder ohne Wertung (kein Ziel gesetzt) */
function useCpaTon(z: Wert | null): "gut" | "schlecht" | null {
  const { zielCpaKonto } = useBoard();
  if (!z || z.spend <= 0 || zielCpaKonto === null) return null;
  if (z.cpa !== null) return z.cpa <= zielCpaKonto ? "gut" : "schlecht";
  return z.spend > zielCpaKonto ? "schlecht" : null;
}

const TON_TEXT = { gut: "text-emerald-700", schlecht: "text-red-700" } as const;

function roasText(z: Wert): string | null {
  return z.umsatz > 0 && z.spend > 0 ? ZAHL.format(z.umsatz / z.spend) : null;
}
function ctrText(z: Wert): string | null {
  return z.impressions > 0 ? `${PROZENT.format((z.klicks / z.impressions) * 100)} %` : null;
}

/**
 * Leistung einer Kampagne, eines Ad Sets oder einer Gruppe (nach dem Muster der „Winning signals“ bei Brandsearch):
 * eine ruhige Fläche, je Kennzahl die Zahl fett und die Bezeichnung klein darunter. Farbe nur am CPA.
 */
function Leistung({ z, className }: { z: Wert | null; className?: string }) {
  const { waehrung } = useBoard();
  const ton = useCpaTon(z);
  if (!z || z.spend <= 0) return null;
  const teile: { label: string; wert: string; Icon: typeof Wallet; klasse?: string }[] = [
    { label: "Spend", wert: geld(z.spend, waehrung, 0) ?? "", Icon: Wallet },
    { label: z.kaeufe === 1 ? "Kauf" : "Käufe", wert: String(z.kaeufe), Icon: ShoppingBag },
    { label: "CPA", wert: z.cpa !== null ? geld(z.cpa, waehrung, 0) ?? "" : "keiner", Icon: Target, klasse: ton ? TON_TEXT[ton] : z.cpa === null ? "text-slate-500" : undefined },
  ];
  const roas = roasText(z);
  const ctr = ctrText(z);
  if (roas) teile.push({ label: "ROAS", wert: roas, Icon: TrendingUp });
  if (ctr) teile.push({ label: "CTR", wert: ctr, Icon: MousePointerClick });
  return (
    <dl className={cn("inline-flex max-w-full flex-wrap divide-x divide-slate-200 rounded-xl bg-slate-50 py-2 tabular-nums", className)}>
      {teile.map(({ label, wert, Icon, klasse }) => (
        <div key={label} className="flex flex-col-reverse px-3.5 first:pl-3 last:pr-3">
          <dt className="mt-0.5 flex items-center gap-1 text-xs leading-4 text-slate-500">
            <Icon className="size-3" aria-hidden /> {label}
          </dt>
          <dd className={cn("whitespace-nowrap text-[15px] font-semibold leading-5 text-slate-900", klasse)}>{wert}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Awareness-Stufe als kleines Etikett, damit sie sich von Targeting und Budget abhebt */
function StufeEtikett({ stufe }: { stufe: string }) {
  return <span className="inline-flex max-w-full items-center truncate rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium leading-4 text-slate-700">{stufe}</span>;
}

/** Lorbeerzweig als Klammer um den Rang, wie das Rang-Etikett bei Brandsearch */
function Lorbeer({ gespiegelt = false }: { gespiegelt?: boolean }) {
  return (
    <svg viewBox="0 0 8 16" aria-hidden className="h-4 w-2 shrink-0 text-amber-600" style={gespiegelt ? { transform: "scaleX(-1)" } : undefined} fill="currentColor">
      <path d="M6.5 15.5C3 13.5 1.2 10.8 1.2 8S3 2.5 6.5.5" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" />
      <ellipse cx="3.6" cy="3.6" rx="1.3" ry="0.75" transform="rotate(-50 3.6 3.6)" />
      <ellipse cx="2" cy="6.6" rx="1.3" ry="0.75" transform="rotate(-75 2 6.6)" />
      <ellipse cx="2" cy="9.6" rx="1.3" ry="0.75" transform="rotate(75 2 9.6)" />
      <ellipse cx="3.6" cy="12.6" rx="1.3" ry="0.75" transform="rotate(50 3.6 12.6)" />
    </svg>
  );
}

// ─────────────── Anzeige ───────────────

/**
 * Anzeigen-Karte nach dem Muster der Brandsearch-Discovery: oben Name, Status mit Laufzeit und der CPA als Etikett,
 * darunter eine Zahlenleiste (Spend, Käufe, ROAS), dann das Creative, dann Hook und Text. Wer Inspiration sammelt,
 * liest zuerst, ob die Anzeige trägt, und erst dann, was sie sagt.
 */
function AnzeigeKachel({
  e,
  liste,
  wert,
  imRaster = false,
}: {
  e: AnzeigeEintrag;
  liste: AnzeigeEintrag[];
  /** Zahlen statt der des Zeitraums (z. B. ganze Laufzeit in der Vergangenheit) */
  wert?: Wert;
  imRaster?: boolean;
}) {
  const { oeffnen, seitenZeigen, rang } = useStruktur();
  const { wb } = useWb();
  const { waehrung } = useBoard();
  const a = e.a;
  const titel = kennungOhneName(a) || a.name;
  const schluessel = eintragSchluessel(e);
  const hook = wb.bewertung(schluessel, "hook");
  const creative = wb.bewertung(schluessel, "creative");
  const kommentare = wb.zaehler(schluessel);
  const text = a.primaryText?.trim() || null;
  const imTest = useTestFuer(a.key);
  const z = wert ?? summe(e.abo ? e.abo.mitglieder.map((m) => m.a.zahlen) : [a.zahlen]);
  const ton = useCpaTon(z);
  const mitSpend = !!z && z.spend > 0;
  const tage = laufzeitTage(e);
  const roas = z && mitSpend ? roasText(z) : null;
  const ctr = z && mitSpend ? ctrText(z) : null;

  const seitenName = a.seite ? seitenText(a.seite) : null;
  const logo = (seitenName ?? a.kennung ?? titel).replace(/[^A-Za-zÄÖÜäöü0-9]/g, "").slice(0, 1).toUpperCase() || "A";
  const platz = rang?.get(e.abo ? e.abo.mitglieder[0].a.key : a.key) ?? null;
  const cpaKlasse = ton ? TON_TEXT[ton] : "text-slate-900";

  return (
    <li className={cn("min-w-0", !imRaster && "w-[18.75rem] shrink-0")}>
      <button
        type="button"
        onClick={() => oeffnen(e, liste)}
        title={`${a.name} öffnen`}
        className="group flex h-full w-full flex-col overflow-hidden rounded-xl border border-slate-200/70 bg-white text-left transition-shadow hover:shadow-[0_6px_20px_-10px_rgb(29_28_27/0.25)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"
      >
        {/* Kopf wie die Brandsearch-Discovery: Absender als Logo, Name, darunter das Ergebnis, rechts Laufzeit und Rang */}
        <div className="flex items-center gap-2 px-2 pt-2">
          <span
            aria-hidden
            title={seitenName ?? undefined}
            className="flex size-7 shrink-0 items-center justify-center rounded-md border border-slate-200/60 bg-slate-900 text-[13px] font-semibold text-white"
          >
            {logo}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-medium leading-5 text-slate-900">{titel}</p>
            <p className="flex min-w-0 items-center gap-1 text-[13px] leading-4 text-slate-500">
              {mitSpend ? (
                <>
                  <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", z!.kaeufe > 0 ? "bg-emerald-600" : "bg-slate-300")} />
                  <span className="truncate">
                    <b className={cn("font-semibold", z!.kaeufe > 0 ? "text-emerald-700" : "text-slate-600")}>{z!.kaeufe}</b> {z!.kaeufe === 1 ? "Kauf" : "Käufe"}
                    {tage !== null && <> · {tage === 1 ? "1 Tag" : `${tage} Tage`}</>}
                  </span>
                </>
              ) : (
                <span className="truncate">{seitenZeigen && seitenName ? seitenName : "noch kein Spend"}</span>
              )}
            </p>
          </div>
          {platz !== null && (
            <span title={`Unter den obersten ${platz} % aller Anzeigen des Kontos nach Spend über die ganze Laufzeit`} className="inline-flex h-7 shrink-0 items-center gap-0.5 rounded-md border border-amber-200 bg-amber-50 px-1.5 text-[15px] font-semibold tabular-nums text-slate-900">
              <Lorbeer />
              <span className="px-0.5">Top {platz} %</span>
              <Lorbeer gespiegelt />
            </span>
          )}
        </div>

        {/* Zahlenzeile wie „7.3M · 59K€ · 1.4K€/d“: Spend, CPA, CTR */}
        <p className="mx-2 mt-2 flex min-w-0 items-center gap-1.5 rounded-lg bg-slate-50 px-2 py-1.5 text-[15px] font-semibold tabular-nums text-slate-900">
          <Wallet className="size-4 shrink-0 text-slate-500" aria-hidden />
          {mitSpend ? (
            <span className="truncate">
              {geld(z!.spend, waehrung, 0)}
              <span className="px-1 font-normal text-slate-400">·</span>
              <span className={cpaKlasse}>{z!.cpa !== null ? `${geld(z!.cpa, waehrung, 0)} CPA` : "kein Kauf"}</span>
              {(roas || ctr) && (
                <>
                  <span className="px-1 font-normal text-slate-400">·</span>
                  <span className="text-slate-700" title={roas && ctr ? `CTR ${ctr}` : undefined}>{roas ? `${roas} ROAS` : `${ctr} CTR`}</span>
                </>
              )}
            </span>
          ) : (
            <span className="text-[13px] font-normal text-slate-500">noch kein Spend</span>
          )}
        </p>

        <div className="relative mx-1 mt-2 overflow-hidden rounded-xl bg-slate-100">
          <Vorschau url={a.bildUrl} alt={`Creative ${titel}`} className="aspect-[4/5] w-full" />
          {a.videoUrl && (
            <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md bg-slate-900/75 px-1.5 py-0.5 text-xs font-medium text-white">
              <Play className="size-3 fill-current" aria-hidden /> Video
            </span>
          )}
          {imTest && (
            <span className="absolute bottom-2 left-2 rounded-md bg-slate-900 px-1.5 py-0.5 text-xs font-medium text-white">
              {TEST_NAME[imTest.test.art]} {imTest.buchstabe}
            </span>
          )}
          {e.abo && <span className="absolute right-2 top-2 rounded-md bg-white/90 px-1.5 py-0.5 text-xs font-medium text-slate-800">in {e.abo.anzahlSets} Ad Sets</span>}
        </div>

        <div className="flex flex-1 flex-col gap-1 px-2.5 pb-2.5 pt-2">
          {a.hook ? (
            <p className="line-clamp-2 text-[13px] font-medium leading-snug text-slate-900">{zitat(a.hook)}</p>
          ) : text ? (
            <p className="line-clamp-2 text-[13px] leading-snug text-slate-600">{text}</p>
          ) : (
            <p className="text-[13px] text-slate-400">kein Hook</p>
          )}
          {(hook?.eigene || creative?.eigene || kommentare.gesamt > 0) && (
            <p className="mt-auto flex flex-wrap items-center gap-x-2 pt-1 text-xs text-slate-500">
              {creative?.eigene && <span>Creative {STUFE[creative.eigene]}</span>}
              {hook?.eigene && <span>Hook {STUFE[hook.eigene]}</span>}
              {kommentare.gesamt > 0 && (
                <span className="inline-flex items-center gap-0.5">
                  <MessageSquare className="size-3" aria-hidden /> {kommentare.gesamt}
                  <span className="sr-only"> Kommentare</span>
                </span>
              )}
            </p>
          )}
        </div>
      </button>
    </li>
  );
}

const STUFE = { 1: "schwach", 2: "okay", 3: "stark" } as const;

// ─────────────── Funnel ───────────────

/** Der Funnel eines Ad Sets als Streifen: jede Seite vom Einstieg bis zum Checkout (und nach dem Kauf, wenn gepflegt) */
function FunnelStreifen({ f, anzahl, mehrere }: { f: FunnelAnsicht; anzahl: number; mehrere: boolean }) {
  const { funnelOeffnen, pruefend } = useStruktur();
  const laeuft = pruefend.has(f.schluessel);
  const stufen = [{ id: "ziel", label: (f.durchlauf?.ziel ?? zielArt(f.url)), bildUrl: f.screenshotUrl }, ...f.schritte.map((s) => ({ id: s.id, label: s.label, bildUrl: s.bildUrl }))];
  const upsellFehlt = !!f.durchlauf && !f.durchlauf.abbruch && !f.schritte.some((s) => NACH_DEM_KAUF.test(s.label));
  return (
    <div className="min-w-0">
      <p className="flex flex-wrap items-baseline gap-x-2 text-xs text-slate-500">
        <span className="font-medium text-slate-800">Funnel {f.label}</span>
        {mehrere && <span>{anzahl === 1 ? "1 Anzeige" : `${anzahl} Anzeigen`}</span>}
        <span>{laeuft ? "wird gerade geprüft, bis zu 2 Min." : f.durchlauf ? `geprüft ${vorZeit(f.durchlauf.stand)}` : "noch nicht geprüft"}</span>
        {f.durchlauf?.abbruch && <span className="text-amber-800">endet vor dem Checkout</span>}
      </p>
      <button
        type="button"
        onClick={() => funnelOeffnen(f)}
        aria-label={`Funnel ${f.label} öffnen`}
        className="mt-2 block max-w-full overflow-x-auto rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"
      >
        <span className="flex items-start gap-2 pb-1">
          {stufen.map((s, i) => (
            <span key={s.id} className="flex shrink-0 items-start gap-2">
              {i > 0 && <ArrowRight className="mt-24 size-3.5 shrink-0 text-slate-400" aria-hidden />}
              <span className="block w-28">
                <Vorschau url={s.bildUrl} alt="" className="block h-52 w-28 rounded-md border border-slate-200 object-top" />
                <span className="mt-1 block truncate text-[11px] text-slate-600">{s.label}</span>
              </span>
            </span>
          ))}
          {!f.durchlauf && (
            <span className="flex shrink-0 items-start gap-2">
              <ArrowRight className="mt-24 size-3.5 shrink-0 text-slate-300" aria-hidden />
              <span className="block w-28">
                <span className="flex h-52 w-28 flex-col items-center justify-center gap-2 rounded-md border border-dashed border-slate-300 px-2 text-center text-[11px] leading-snug text-slate-500">
                  {laeuft && <Loader2 className="size-4 animate-spin" aria-hidden />}
                  {laeuft ? "Wird bis in den Checkout durchlaufen" : "Weg bis zum Checkout noch nicht geprüft"}
                </span>
                <span className="mt-1 block truncate text-[11px] text-slate-400">Weiter</span>
              </span>
            </span>
          )}
          {upsellFehlt && (
            <span className="flex shrink-0 items-start gap-2">
              <ArrowRight className="mt-24 size-3.5 shrink-0 text-slate-300" aria-hidden />
              <span className="block w-28">
                <span className="flex h-52 w-28 items-center justify-center rounded-md border border-dashed border-slate-300 px-2 text-center text-[11px] leading-snug text-slate-500">Nach dem Kauf: Upsell als Bild hinzufügen</span>
                <span className="mt-1 block truncate text-[11px] text-slate-400">Post-Purchase</span>
              </span>
            </span>
          )}
        </span>
      </button>
    </div>
  );
}

// ─────────────── Ad Set ───────────────

function AdSetZeile({ z, k }: { z: RahmenZeile; k: KampagneAnsicht }) {
  const { reiter, ablegen, anzeigeNeu, adsetBearbeiten } = useStruktur();
  const { ansicht, waehrung } = useBoard();
  const [drueber, setDrueber] = useState(false);
  const s: AdSetAnsicht | null = z.art === "adset" ? z.sets[0] : null;
  const planSet = reiter === "geplant" && s?.planId ? s.planId : null;
  const ziel = planSet && ablegen ? planSet : null;

  // Funnels der Zeile: je Zielseite einmal, mit der Zahl der Anzeigen dorthin
  const jeFunnel = new Map<string, { f: FunnelAnsicht; anzahl: number }>();
  for (const e of z.eintraege) {
    const f = funnelFuer(ansicht.funnels, eintragKeys(e), e.a.zielseite?.url ?? e.a.meta?.linkUrl);
    if (!f) continue;
    const x = jeFunnel.get(f.schluessel);
    if (x) x.anzahl += 1;
    else jeFunnel.set(f.schluessel, { f, anzahl: 1 });
  }
  if (!jeFunnel.size) {
    const zs = s?.zielseite?.url ?? null;
    const f = zs ? funnelFuer(ansicht.funnels, [], zs) : null;
    if (f) jeFunnel.set(f.schluessel, { f, anzahl: 0 });
  }
  const funnels = [...jeFunnel.values()].sort((a, b) => b.anzahl - a.anzahl);

  const budget = s ? (s.budget.istTag !== null ? `${geldKurz(s.budget.istTag, waehrung)} am Tag` : s.budget.plan) : null;
  const abweichungen = z.sets.flatMap((x) => x.abweichungen);

  return (
    <div
      onDragOver={
        ziel
          ? (ev) => {
              if (!ev.dataTransfer.types.includes(ZIEH_TYP)) return;
              ev.preventDefault();
              ev.dataTransfer.dropEffect = "copy";
              setDrueber(true);
            }
          : undefined
      }
      onDragLeave={ziel ? () => setDrueber(false) : undefined}
      onDrop={
        ziel
          ? (ev) => {
              const id = ev.dataTransfer.getData(ZIEH_TYP);
              setDrueber(false);
              if (!id) return;
              ev.preventDefault();
              ablegen!(id, ziel);
            }
          : undefined
      }
      className={cn("relative rounded-lg py-4 pl-5 transition-colors", drueber && "bg-amber-50 ring-2 ring-amber-400")}
    >
      {/* Baumlinie: Ad Set hängt an der Kampagne */}
      <span aria-hidden className="absolute bottom-0 left-1.5 top-0 w-px bg-slate-200" />
      <span aria-hidden className="absolute left-1.5 top-[1.6rem] h-px w-2.5 bg-slate-200" />

      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h4 className="flex min-w-0 items-center gap-2 text-sm font-medium text-slate-900">
            <StatusPunkt status={z.status} />
            <span className="truncate">{z.name}</span>
          </h4>
          <div className="mt-1 space-y-1.5 pl-4">
            {z.stufe && <StufeEtikett stufe={z.stufe} />}
            <Daten
              teile={[
                s?.meta?.targetingKurz,
                budget,
                s?.meta?.start ? spanne(s.meta.start, s.meta.ende) : null,
                z.eintraege.length === 1 ? "1 Anzeige" : `${z.eintraege.length} Anzeigen`,
              ]}
            />
            <Leistung z={summe(z.sets.map((x) => x.zahlen))} className="mt-1" />
            {abweichungen.length > 0 && (
              <p className="mt-0.5 text-xs text-amber-800" title={abweichungen.map((x) => `${x.label}: soll ${x.soll}, ist ${x.ist}`).join("\n")}>
                {abweichungen.length === 1 ? `Abweichung: ${abweichungen[0].label}` : `${abweichungen.length} Abweichungen vom Setup`}
              </p>
            )}
          </div>
        </div>
        {planSet && adsetBearbeiten && k.planId && (
          <Button type="button" variant="ghost" size="sm" className="h-8 text-slate-600" onClick={() => adsetBearbeiten(k.planId!, planSet)}>
            <Pencil /> Ad Set
          </Button>
        )}
      </div>

      {/* Anzeigen und Funnel nebeneinander, solange Platz ist; viele Anzeigen schieben den Funnel darunter */}
      <div className="mt-3 flex flex-wrap items-start gap-x-12 gap-y-5">
        <ul aria-label={`Anzeigen in ${z.name}`} className="flex max-w-full gap-3 overflow-x-auto pb-1">
          {z.eintraege.map((e) => (
            <AnzeigeKachel key={e.key} e={e} liste={z.eintraege} />
          ))}
          {planSet && anzeigeNeu && (
            <li className="w-[18.75rem] shrink-0">
              <button
                type="button"
                onClick={() => anzeigeNeu(planSet)}
                className="flex aspect-[4/5] w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 px-4 text-center text-xs text-slate-500 transition-colors hover:border-slate-500 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"
              >
                <Plus className="size-4" aria-hidden />
                {z.eintraege.length ? "Anzeige planen" : "Creative aus der Freigabe hierher ziehen oder Anzeige planen"}
              </button>
            </li>
          )}
          {!z.eintraege.length && !planSet && <li className="text-sm text-slate-500">{z.leerText ?? "Keine Anzeigen."}</li>}
        </ul>
        {funnels.length ? (
          <div className="max-w-full space-y-5">
            {funnels.map(({ f, anzahl }) => (
              <FunnelStreifen key={f.schluessel} f={f} anzahl={anzahl} mehrere={funnels.length > 1} />
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-500">Funnel: keine Zielseite hinterlegt.</p>
        )}
      </div>
    </div>
  );
}

// ─────────────── Kampagne ───────────────

export function KampagneBlock({ k, startOffen }: { k: KampagneAnsicht; startOffen: boolean }) {
  const { reiter, kampagneBearbeiten, adsetNeu, oeffnen, funnelOeffnen } = useStruktur();
  const { waehrung } = useBoard();
  const [offen, setOffen] = useState(startOffen);
  const tests = erkenneTests(k);
  const einzeln = new Map(einzelEintraege([k]).map((e) => [e.key, e]));
  const zeilen = zeilenBauen(k);
  const alle = zeilen.flatMap((z) => z.eintraege);
  const { einzig } = creativeVertreter(alle);
  const anzeigen = anzahlAnzeigen(k);
  const budget = k.budget.istTag !== null ? `${geldKurz(k.budget.istTag, waehrung)} am Tag` : k.budget.plan;
  const planbar = reiter === "geplant" && !!k.planId;
  const inhaltId = `kampagne-${k.key.replace(/[^a-zA-Z0-9_-]/g, "_")}`;

  return (
    <TestJeAnzeige value={testJeAnzeige(tests)}>
      <section aria-label={k.name} className="border-t border-slate-200 py-5 first:border-t-0 first:pt-0">
        <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
          <button
            type="button"
            aria-expanded={offen}
            aria-controls={inhaltId}
            onClick={() => setOffen((x) => !x)}
            className="flex min-w-0 basis-full items-start gap-2 rounded-md text-left sm:basis-0 sm:flex-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"
          >
            {offen ? <ChevronDown className="mt-0.5 size-4 shrink-0 text-slate-500" aria-hidden /> : <ChevronRight className="mt-0.5 size-4 shrink-0 text-slate-500" aria-hidden />}
            <span className="min-w-0">
              <span className="flex min-w-0 items-center gap-2">
                <StatusPunkt status={k.status} />
                <span className="truncate text-[15px] font-semibold text-slate-900">{k.name}</span>
              </span>
              <span className="mt-1 block">
                <Daten
                  teile={[
                    k.status === "live" && reiter === "vergangenheit" ? "Kampagne läuft noch" : null,
                    k.bucket ? BUCKET_LABEL[k.bucket] : null,
                    k.budget.ebene,
                    budget,
                    k.meta?.start ? spanne(k.meta.start, k.meta.stop) : null,
                    k.adsets.length === 1 ? "1 Ad Set" : `${k.adsets.length} Ad Sets`,
                    tests.length ? (tests.length === 1 ? "1 A/B-Test" : `${tests.length} A/B-Tests`) : null,
                    anzeigen === 1 ? "1 Anzeige" : `${anzeigen} Anzeigen`,
                  ]}
                />
              </span>
              <Leistung z={summe([k.zahlen])} className="mt-2" />
              {k.zweck && <span className="mt-1 block max-w-[75ch] text-xs text-slate-600">{k.zweck}</span>}
            </span>
          </button>
          {planbar && (
            <div className="flex shrink-0 gap-1 pl-5 sm:pl-0">
              {kampagneBearbeiten && (
                <Button type="button" variant="ghost" size="sm" className="h-8 text-slate-600" onClick={() => kampagneBearbeiten(k.planId!)}>
                  <Pencil /> Kampagne
                </Button>
              )}
              {adsetNeu && (
                <Button type="button" variant="outline" size="sm" className="h-8" onClick={() => adsetNeu(k.planId!)}>
                  <Plus /> Ad Set
                </Button>
              )}
            </div>
          )}
        </div>

        {!offen && einzig.length > 0 && (
          <ul aria-label={`Creatives in ${k.name}`} className="mt-3 flex gap-1.5 overflow-x-auto pl-6">
            {einzig.slice(0, 12).map((e) => (
              <li key={e.key} className="shrink-0">
                <button type="button" onClick={() => oeffnen(e, einzig)} title={e.a.name} className="block rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500">
                  <Vorschau url={e.a.bildUrl} alt={e.a.name} className="h-14 w-11 rounded" />
                </button>
              </li>
            ))}
            {einzig.length > 12 && (
              <li className="flex shrink-0 items-center px-1">
                <button type="button" onClick={() => setOffen(true)} className="text-xs text-slate-600 underline-offset-2 hover:underline">
                  +{einzig.length - 12} weitere
                </button>
              </li>
            )}
          </ul>
        )}

        {offen && (
          <div id={inhaltId} className="mt-2 pl-1">
            {tests.map((t) => (
              <TestBlock
                key={t.key}
                t={t}
                onFunnel={funnelOeffnen}
                onAnzeige={(key, keys) => {
                  const e = einzeln.get(key);
                  if (e) oeffnen(e, keys.map((x) => einzeln.get(x)).filter((x): x is AnzeigeEintrag => !!x));
                }}
              />
            ))}
            {zeilen.length ? (
              zeilen.map((z) => <AdSetZeile key={z.key} z={z} k={k} />)
            ) : (
              <p className="py-3 pl-6 text-sm text-slate-500">Noch kein Ad Set. {planbar ? "Lege oben rechts eins an." : ""}</p>
            )}
          </div>
        )}
      </section>
    </TestJeAnzeige>
  );
}

// ─────────────── Anzeigen geordnet (statt Struktur) ───────────────

/**
 * Alle Anzeigen als Raster, ohne Kampagnen und Ad Sets: eine Liste (Spend, CPA, Laufzeit) oder Gruppen (Angle, Seite)
 * mit Überschrift und Summe. Die Karten sind dieselben wie in der Struktur, Pfeile in der Detailansicht blättern
 * durch die Gruppe.
 */
export function KartenRaster({ gruppen, basis }: { gruppen: Gruppe[]; basis: Basis }) {
  if (!gruppen.some((g) => g.eintraege.length)) return <p className="rounded-lg border border-dashed border-slate-300 px-6 py-10 text-center text-sm text-slate-600">Keine Anzeigen.</p>;
  return (
    <div className="space-y-10">
      {gruppen.map((g) => (
        <section key={g.key} aria-label={g.titel ?? "Anzeigen"}>
          {g.titel && (
            <div className="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-slate-200 pb-2">
              <h3 className="text-sm font-semibold text-slate-900">{g.titel}</h3>
              <span className="text-xs text-slate-500">{g.eintraege.length === 1 ? "1 Anzeige" : `${g.eintraege.length} Anzeigen`}</span>
              <Leistung z={g.summe} className="basis-full" />
            </div>
          )}
          <ul aria-label={g.titel ? `Anzeigen: ${g.titel}` : "Anzeigen"} className="grid grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] gap-3">
            {g.eintraege.map((e) => (
              <AnzeigeKachel
                key={e.key}
                e={e}
                liste={g.eintraege}
                imRaster
                wert={basis === "laufzeit" ? wertVon(e, basis) : undefined}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
