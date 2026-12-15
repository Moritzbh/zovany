"use client";

/**
 * KAMPAGNEN-BOARD · Reiter Live, Geplant, Vergangenheit: dieselbe Darstellung für drei Zustände.
 *
 * Live: was gerade ausgeliefert wird, Kampagne → Ad Set → Anzeigen mit Funnel daneben.
 * Geplant: links die Freigabe (fertige Creatives), rechts der Plan in derselben Struktur. Ein Creative wird in ein Ad
 * Set gezogen (oder über „In den Plan“ gewählt), der Anzeigen-Dialog ist mit Bild, Hook und Text vorbefüllt; nach dem
 * Speichern ist das Creative freigegeben und steht als geplante Anzeige im Ad Set.
 * Vergangenheit: alles, was nicht mehr läuft, nach Monat, Kampagnen zugeklappt mit einer Reihe Creatives.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GripVertical, Inbox, Play, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { BoardAnsicht, FunnelAnsicht, KampagneAnsicht, PlanAnzeige } from "@/types/kampagnen-board";
import type { CreativeKarte } from "@/types/whiteboard";
import { AnzeigeDetail, type DetailEintrag } from "../anzeige-detail";
import { BoardKontext, useBoard } from "../kontext";
import { neueId } from "../plan-ansicht";
import { AdSetDialog, AnzeigeDialog, KampagneDialog } from "../plan-dialoge";
import type { KampagnenBoard } from "../use-kampagnen-board";
import { einzelEintraege, kurzUrl, zitat, type AnzeigeEintrag } from "../whiteboard/eintraege";
import { freigabeStatus } from "../whiteboard/freigabe-steuerung";
import { WbKontext, type WbKontextWert } from "../whiteboard/teile";
import type { WhiteboardZustand } from "../whiteboard/use-whiteboard";
import { kampagnenEnde, monatVon, vergangenheitListe, zuschneiden, type StrukturReiter } from "./auswahl";
import { FunnelDetail } from "./funnel-detail";
import { FunnelListe } from "./funnel-liste";
import { KampagneBlock, KartenRaster, StrukturKontext, ZIEH_TYP, type StrukturKontextWert } from "./teile";
import { ORDNUNG_LABEL, alleKarten, nachSeite, ordnen, raenge, seitenIn, type Ordnung, type SeiteWahl } from "./ordnen";

const KEINE: ReadonlySet<string> = new Set();

/** Ab diesem Alter gilt ein Durchlauf als veraltet und wird beim Öffnen neu geprüft */
const FRISCH_MS = 24 * 3_600_000;
/** Je Sitzung nur ein Versuch je Funnel (sonst liefe ein fehlschlagender Lauf bei jedem Reiterwechsel neu) */
const versucht = new Set<string>();
const nichts = () => {};

type Dialog =
  | { art: "kampagne"; id: string | null }
  | { art: "adset"; kampagneId: string; id: string | null }
  | { art: "anzeige"; adsetId: string; id: string | null; vorlage?: Partial<PlanAnzeige>; creativeId?: string };

/** Creative-IDs, die schon als Anzeige im Plan stehen */
export function geplanteCreatives(ansicht: BoardAnsicht): Set<string> {
  return new Set(ansicht.plan.dokument.kampagnen.flatMap((k) => k.adsets.flatMap((s) => s.anzeigen.map((a) => a.creativeId).filter((x): x is string => !!x))));
}

export function StrukturAnsicht({ reiter, board, ansicht, wb }: { reiter: StrukturReiter | "funnels"; board: KampagnenBoard; ansicht: BoardAnsicht; wb: WhiteboardZustand }) {
  return (
    <BoardKontext board={board} ansicht={ansicht} planen={reiter === "geplant"}>
      <Innen reiter={reiter} board={board} ansicht={ansicht} wb={wb} />
    </BoardKontext>
  );
}

function Innen({ reiter: ansichtReiter, board, ansicht, wb }: { reiter: StrukturReiter | "funnels"; board: KampagnenBoard; ansicht: BoardAnsicht; wb: WhiteboardZustand }) {
  const { doc, aendern } = useBoard();
  const funnelReiter = ansichtReiter === "funnels";
  const reiter: StrukturReiter = funnelReiter ? "vergangenheit" : ansichtReiter;
  const [detail, setDetail] = useState<{ key: string; liste: DetailEintrag[] } | null>(null);
  const [funnel, setFunnel] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  /** Creative, das gerade in den Plan übernommen wird: wird freigegeben, sobald die Anzeige im Plan steht */
  const wartend = useRef<string | null>(null);

  const reiterKampagnen = useMemo<KampagneAnsicht[]>(
    () => (reiter === "vergangenheit" ? vergangenheitListe(ansicht.kampagnen, wb.vergangenheit) : zuschneiden(ansicht.kampagnen, reiter)),
    [reiter, ansicht.kampagnen, wb.vergangenheit]
  );

  // Filter nach Facebook-Seite und Ordnung: nur Live und Vergangenheit (Geplantes hat noch keinen Absender)
  const werkzeuge = !funnelReiter && reiter !== "geplant";
  const seiten = useMemo(() => seitenIn([...ansicht.kampagnen, ...wb.vergangenheit]), [ansicht.kampagnen, wb.vergangenheit]);
  const seitenImReiter = useMemo(() => seitenIn(reiterKampagnen), [reiterKampagnen]);
  const [seiteWahl, setSeiteWahl] = useState<string | null>(null);
  const [ordnungWahl, setOrdnungWahl] = useState<Ordnung>("struktur");
  const seite = werkzeuge && seiteWahl && seitenImReiter.some((x) => x.id === seiteWahl) ? seiteWahl : null;
  const mitStrecke = reiterKampagnen.some((k) => !!k.strecke);
  const ordnung: Ordnung = !werkzeuge || (ordnungWahl === "seite" && seiten.length < 2) || (ordnungWahl === "strecke" && !mitStrecke) ? "struktur" : ordnungWahl;
  const kampagnen = useMemo(() => nachSeite(reiterKampagnen, seite), [reiterKampagnen, seite]);
  const basis = reiter === "vergangenheit" ? "laufzeit" : "zeitraum";
  // Rang über alle Anzeigen des Kontos (live und Vergangenheit), unabhängig von Reiter und Filter
  const rang = useMemo(() => {
    const jeKey = new Map<string, KampagneAnsicht>();
    for (const k of [...ansicht.kampagnen, ...wb.vergangenheit]) jeKey.set(k.key, k);
    return raenge([...jeKey.values()].flatMap((k) => k.adsets.flatMap((s) => s.anzeigen)));
  }, [ansicht.kampagnen, wb.vergangenheit]);
  const gruppen = useMemo(() => (ordnung === "struktur" ? null : ordnen(alleKarten(kampagnen), ordnung, basis)), [kampagnen, ordnung, basis]);

  const imPlan = useMemo(() => geplanteCreatives(ansicht), [ansicht]);

  // Source of truth: Funnels mit Live-Anzeigen ohne frischen Durchlauf sofort prüfen, einer nach dem anderen
  const [pruefend, setPruefend] = useState<ReadonlySet<string>>(KEINE);
  const clientId = ansicht.client.id;
  const funnels = ansicht.funnels;
  // Nur beim Verlassen abbrechen; neue Daten nach jedem Lauf dürfen die Schlange nicht stoppen
  const montiert = useRef(true);
  useEffect(() => {
    montiert.current = true;
    return () => {
      montiert.current = false;
    };
  }, []);
  useEffect(() => {
    const jetzt = Date.now();
    const faellig = funnels
      .filter((f) => f.anzeigen.some((a) => a.status === "live"))
      .filter((f) => !f.durchlauf || jetzt - new Date(f.durchlauf.stand).getTime() > FRISCH_MS)
      .filter((f) => !versucht.has(`${clientId}|${f.schluessel}`));
    if (!faellig.length) return;
    for (const f of faellig) versucht.add(`${clientId}|${f.schluessel}`);
    void (async () => {
      for (const f of faellig) {
        if (!montiert.current) return;
        setPruefend((p) => new Set([...p, f.schluessel]));
        try {
          await fetch(`/api/clients/${clientId}/kampagnen-board/funnel/durchlauf`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: f.url }) });
        } catch {
          // Fehler zeigt der Funnel über „noch nicht durchlaufen“; der Cron versucht es wieder
        }
        setPruefend((p) => {
          const n = new Set(p);
          n.delete(f.schluessel);
          return n;
        });
        if (montiert.current) await board.laden({ still: true });
      }
    })();
  }, [funnels, clientId, board]);
  const freigaben = useMemo(() => wb.freigaben.filter((c) => !imPlan.has(c.id)), [wb.freigaben, imPlan]);

  // Nach dem Speichern der Anzeige: Creative freigeben (lädt nichts hoch, solange ALLOW_AUTONOMOUS_DEPLOY aus ist)
  useEffect(() => {
    const id = wartend.current;
    if (!id || !imPlan.has(id)) return;
    wartend.current = null;
    const c = wb.freigaben.find((x) => x.id === id);
    if (!c || c.approvalStatus === "approved") return;
    void wb.freigeben([c.id]).then((r) => {
      if (r.ok.length) toast.success(`${c.name || "Creative"} freigegeben und im Plan`);
      else toast.error(`Im Plan, aber nicht freigegeben: ${r.fehler[0]?.fehler ?? "Freigabe fehlgeschlagen."}`);
    });
  }, [imPlan, wb]);

  const kontext = useMemo<WbKontextWert>(
    () => ({
      wb,
      filter: "alle",
      passt: () => true,
      kommentareOeffnen: nichts,
      auswahl: KEINE,
      auswahlUmschalten: nichts,
      auswahlSetzen: nichts,
      ideePlanen: nichts,
      vorbildUebernehmen: nichts,
      anzeigeBearbeiten: (adsetId, anzeigeId) => setDialog({ art: "anzeige", adsetId, id: anzeigeId }),
      anzeigeOeffnen: nichts,
      aufgeklappt: KEINE,
      strukturUmschalten: nichts,
      funnelBearbeiten: nichts,
      neuerZettel: null,
      ziehenBewegen: nichts,
      ziehenEnde: nichts,
      groesseSpeichern: nichts,
      neuLaden: () => void board.laden({ still: true }),
    }),
    [wb, board]
  );

  const uebernehmen = useCallback(
    (c: CreativeKarte, adsetId: string) => {
      const ziel = c.zielUrl ? { label: kurzUrl(c.zielUrl), url: c.zielUrl } : undefined;
      wartend.current = c.id;
      setDialog({
        art: "anzeige",
        adsetId,
        id: null,
        creativeId: c.id,
        vorlage: {
          name: c.name || "",
          status: "geplant",
          bildUrl: c.bildUrl,
          bildId: null,
          winkel: c.angle ?? "",
          hook: c.hook && !c.hookAusText ? c.hook : undefined,
          headline: c.headline || "",
          primaryText: c.primaryText || undefined,
          beschreibung: c.beschreibung || undefined,
          cta: c.cta || undefined,
          creativeId: c.id,
          ...(ziel ? { zielseite: ziel } : {}),
        },
      });
    },
    []
  );

  /** Ablegen ohne geplantes Ad Set: neue Entwurfs-Kampagne mit einem Ad Set anlegen, dann wie gewohnt */
  const inNeueKampagne = useCallback(
    (c: CreativeKarte) => {
      const kId = neueId();
      const sId = neueId();
      const heute = new Date().toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", timeZone: "Europe/Berlin" });
      const ok = aendern("Entwurfs-Kampagne angelegt", (d) => {
        d.kampagnen.push({ id: kId, name: `Entwurf ${heute}`, bucket: "testing", status: "entwurf", budget: "", budgetTag: null, zweck: "", metaCampaignId: null, adsets: [{ id: sId, name: "Ad Set 1", status: "entwurf", budget: "", budgetTag: null, stufe: "", zielseite: null, metaAdsetId: null, anzeigen: [] }] });
      });
      if (ok) uebernehmen(c, sId);
    },
    [aendern, uebernehmen]
  );

  const struktur = useMemo<StrukturKontextWert>(
    () => ({
      reiter,
      pruefend,
      seitenZeigen: seiten.length > 1 && !seite,
      rang,
      oeffnen: (e: AnzeigeEintrag, liste: AnzeigeEintrag[]) => setDetail({ key: e.key, liste: liste.map((x) => ({ art: "anzeige", e: x })) }),
      funnelOeffnen: (f: FunnelAnsicht) => setFunnel(f.schluessel),
      ...(reiter === "geplant"
        ? {
            ablegen: (creativeId: string, adsetId: string) => {
              const c = freigaben.find((x) => x.id === creativeId);
              if (c) uebernehmen(c, adsetId);
            },
            kampagneBearbeiten: (id: string) => setDialog({ art: "kampagne", id }),
            adsetNeu: (kampagneId: string) => setDialog({ art: "adset", kampagneId, id: null }),
            adsetBearbeiten: (kampagneId: string, id: string) => setDialog({ art: "adset", kampagneId, id }),
            anzeigeNeu: (adsetId: string) => setDialog({ art: "anzeige", adsetId, id: null }),
          }
        : {}),
    }),
    [reiter, freigaben, uebernehmen, pruefend, seiten.length, seite, rang]
  );

  // Anzeigen, die der Funnel nennt, über alle Kampagnen auflösen (auch Vergangenheit)
  const alleEinzeln = useMemo(() => new Map(einzelEintraege([...ansicht.kampagnen, ...wb.vergangenheit]).map((e) => [e.key, e])), [ansicht.kampagnen, wb.vergangenheit]);
  const offenerFunnel = funnel ? ansicht.funnels.find((f) => f.schluessel === funnel) ?? null : null;

  const planAdsets = useMemo(
    () => doc.kampagnen.flatMap((k) => k.adsets.map((s) => ({ id: s.id, text: `${k.name} › ${s.name}` }))),
    [doc]
  );

  const inhalt = funnelReiter ? (
    <FunnelListe funnels={ansicht.funnels} onOeffnen={(f) => setFunnel(f.schluessel)} />
  ) : (
    <>
      {werkzeuge && reiterKampagnen.length > 0 && (
        <Werkzeugleiste seiten={seitenImReiter} seite={seite} onSeite={setSeiteWahl} ordnung={ordnung} onOrdnung={setOrdnungWahl} mitSeite={seiten.length > 1} mitStrecke={mitStrecke} basis={basis} />
      )}
      {gruppen ? (
        <KartenRaster gruppen={gruppen} basis={basis} />
      ) : (
        <Liste reiter={reiter} kampagnen={kampagnen} onKampagneNeu={reiter === "geplant" ? () => setDialog({ art: "kampagne", id: null }) : undefined} />
      )}
    </>
  );

  return (
    <WbKontext value={kontext}>
      <StrukturKontext value={struktur}>
        {reiter === "geplant" ? (
          <div className="grid gap-8 lg:grid-cols-[17rem_minmax(0,1fr)]">
            <FreigabeSpalte
              freigaben={freigaben}
              planAdsets={planAdsets}
              onOeffnen={(c) => setDetail({ key: `creative:${c.id}`, liste: freigaben.map((x) => ({ art: "creative", c: x })) })}
              onInPlan={uebernehmen}
              onNeueKampagne={inNeueKampagne}
            />
            <div className="min-w-0">{inhalt}</div>
          </div>
        ) : (
          inhalt
        )}

        <AnzeigeDetail
          eintraege={detail?.liste ?? []}
          aktiv={detail?.key ?? null}
          onAktiv={(key) => setDetail((d) => (d ? { ...d, key } : d))}
          onSchliessen={() => setDetail(null)}
          onBearbeiten={(adsetId, anzeigeId) => {
            setDetail(null);
            setDialog({ art: "anzeige", adsetId, id: anzeigeId });
          }}
        />
        <FunnelDetail
          f={offenerFunnel}
          onSchliessen={() => setFunnel(null)}
          onAnzeige={(key) => {
            const e = alleEinzeln.get(key);
            if (!e) return;
            setFunnel(null);
            setDetail({ key, liste: [{ art: "anzeige", e }] });
          }}
        />
        {dialog?.art === "kampagne" && <KampagneDialog kampagneId={dialog.id} onSchliessen={() => setDialog(null)} />}
        {dialog?.art === "adset" && <AdSetDialog kampagneId={dialog.kampagneId} adsetId={dialog.id} onSchliessen={() => setDialog(null)} />}
        {dialog?.art === "anzeige" && (
          <AnzeigeDialog
            adsetId={dialog.adsetId}
            anzeigeId={dialog.id}
            vorlage={dialog.vorlage}
            // Abgebrochen: das Creative bleibt in der Freigabe (freigegeben wird erst, wenn die Anzeige im Plan steht)
            onSchliessen={() => setDialog(null)}
          />
        )}
      </StrukturKontext>
    </WbKontext>
  );
}

// ─────────────── Seite und Ordnung ───────────────

const SEGMENT = "min-h-9 whitespace-nowrap rounded-md px-3 text-[13px] font-medium text-slate-600 transition-colors hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 sm:min-h-8";
const AUSWAHL = "h-9 rounded-md border border-slate-200 bg-white px-2 text-[13px] text-slate-800 hover:border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 sm:h-8";
/** Bis zu so vielen Seiten als Umschalter, darüber als Auswahlliste */
const SEGMENT_MAX = 4;

function Werkzeugleiste({
  seiten,
  seite,
  onSeite,
  ordnung,
  onOrdnung,
  mitSeite,
  mitStrecke,
  basis,
}: {
  seiten: SeiteWahl[];
  seite: string | null;
  onSeite: (id: string | null) => void;
  ordnung: Ordnung;
  onOrdnung: (o: Ordnung) => void;
  /** Board hat mehr als eine Seite: Filter und Ordnung „Seite“ anbieten */
  mitSeite: boolean;
  /** Mindestens eine Kampagne hat eine Strecke: Ordnung „Strecke“ anbieten */
  mitStrecke: boolean;
  basis: "zeitraum" | "laufzeit";
}) {
  const gesamt = seiten.reduce((n, s) => n + s.anzahl, 0);
  const ordnungen = (Object.keys(ORDNUNG_LABEL) as Ordnung[]).filter((o) => (o !== "seite" || mitSeite) && (o !== "strecke" || mitStrecke));
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      {mitSeite && seiten.length > 1 ? (
        seiten.length <= SEGMENT_MAX ? (
          <div role="radiogroup" aria-label="Facebook-Seite" className="flex max-w-full overflow-x-auto rounded-lg bg-slate-100 p-1">
            {[{ id: null, name: "Alle Seiten", anzahl: gesamt }, ...seiten].map((x) => (
              <button key={x.id ?? "alle"} type="button" role="radio" aria-checked={seite === x.id} onClick={() => onSeite(x.id)} className={cn(SEGMENT, seite === x.id && "bg-white text-slate-900 shadow-sm")}>
                {x.name} <span className="ml-1 text-xs font-normal tabular-nums text-slate-500">{x.anzahl}</span>
              </button>
            ))}
          </div>
        ) : (
          <label className="flex items-center gap-2 text-xs text-slate-600">
            Seite
            <select value={seite ?? ""} onChange={(ev) => onSeite(ev.target.value || null)} className={AUSWAHL}>
              <option value="">Alle Seiten ({gesamt})</option>
              {seiten.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name} ({x.anzahl})
                </option>
              ))}
            </select>
          </label>
        )
      ) : (
        <span />
      )}
      <div className="flex flex-col items-end gap-1">
        <label className="flex items-center gap-2 text-xs text-slate-600">
          Ordnen nach
          <select value={ordnung} onChange={(ev) => onOrdnung(ev.target.value as Ordnung)} className={AUSWAHL}>
            {ordnungen.map((o) => (
              <option key={o} value={o}>
                {o === "struktur" ? "Kampagnen (wie im Konto)" : o === "cpa" ? "CPA, bester zuerst" : o === "spend" ? "Spend, höchster zuerst" : o === "laufzeit" ? "Laufzeit, längste zuerst" : `${ORDNUNG_LABEL[o]}, gruppiert`}
              </option>
            ))}
          </select>
        </label>
        {ordnung !== "struktur" && ordnung !== "laufzeit" && (
          <span className="text-[11px] text-slate-500">{basis === "laufzeit" ? "Spend und Käufe über die ganze Laufzeit" : "Spend und Käufe im gewählten Zeitraum"}</span>
        )}
      </div>
    </div>
  );
}

// ─────────────── Liste der Kampagnen ───────────────

const LEER: Record<StrukturReiter, string> = {
  live: "Gerade läuft keine Anzeige im Konto.",
  geplant: "Noch nichts geplant.",
  vergangenheit: "Noch keine beendeten oder pausierten Anzeigen.",
};

function Liste({ reiter, kampagnen, onKampagneNeu }: { reiter: StrukturReiter; kampagnen: KampagneAnsicht[]; onKampagneNeu?: () => void }) {
  const kopf = onKampagneNeu && (
    <div className="mb-4 flex justify-end">
      <Button type="button" variant="outline" size="sm" className="h-9" onClick={onKampagneNeu}>
        <Plus /> Kampagne planen
      </Button>
    </div>
  );

  if (!kampagnen.length)
    return (
      <div>
        {kopf}
        <p className="rounded-lg border border-dashed border-slate-300 px-6 py-10 text-center text-sm text-slate-600">{LEER[reiter]}</p>
      </div>
    );

  if (reiter !== "vergangenheit") {
    // Nach Strecke (Marke oder Geschäftsstrecke aus dem Plan), sobald eine Kampagne eine hat; ohne Strecke zuletzt
    const strecken: { strecke: string | null; liste: KampagneAnsicht[] }[] = [];
    for (const k of kampagnen) {
      const s = k.strecke || null;
      const g = strecken.find((x) => x.strecke === s);
      if (g) g.liste.push(k);
      else strecken.push({ strecke: s, liste: [k] });
    }
    strecken.sort((a, b) => Number(a.strecke === null) - Number(b.strecke === null));
    if (!strecken.some((g) => g.strecke !== null))
      return (
        <div>
          {kopf}
          {kampagnen.map((k) => (
            <KampagneBlock key={k.key} k={k} startOffen />
          ))}
        </div>
      );
    return (
      <div>
        {kopf}
        <div className="space-y-10">
          {strecken.map(({ strecke, liste }) => {
            const anzeigen = liste.reduce((n, k) => n + k.adsets.reduce((m, s) => m + s.anzeigen.length, 0), 0);
            return (
              <section key={strecke ?? "ohne"} aria-label={strecke ?? "Ohne Strecke"}>
                <h3 className="mb-4 border-b-2 border-slate-900 pb-2 text-sm font-semibold text-slate-900">
                  {strecke ?? "Ohne Strecke"}{" "}
                  <span className="font-normal text-slate-500">
                    · {liste.length === 1 ? "1 Kampagne" : `${liste.length} Kampagnen`} · {anzeigen === 1 ? "1 Anzeige" : `${anzeigen} Anzeigen`}
                  </span>
                </h3>
                <div>
                  {liste.map((k) => (
                    <KampagneBlock key={k.key} k={k} startOffen />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    );
  }

  // Vergangenheit: nach Monat, Kampagnen zugeklappt
  const monate: { monat: string; liste: KampagneAnsicht[] }[] = [];
  for (const k of kampagnen) {
    const m = monatVon(kampagnenEnde(k));
    const letzte = monate.at(-1);
    if (letzte?.monat === m) letzte.liste.push(k);
    else monate.push({ monat: m, liste: [k] });
  }
  return (
    <div className="space-y-10">
      {monate.map(({ monat, liste }) => (
        <section key={monat} aria-label={monat}>
          <h3 className="mb-4 border-b border-slate-200 pb-2 text-sm font-semibold text-slate-900">
            {monat} <span className="font-normal text-slate-500">· {liste.length === 1 ? "1 Kampagne" : `${liste.length} Kampagnen`}</span>
          </h3>
          <div>
            {liste.map((k) => (
              <KampagneBlock key={k.key} k={k} startOffen={false} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

// ─────────────── Freigabe ───────────────

function FreigabeSpalte({
  freigaben,
  planAdsets,
  onOeffnen,
  onInPlan,
  onNeueKampagne,
}: {
  freigaben: CreativeKarte[];
  planAdsets: { id: string; text: string }[];
  onOeffnen: (c: CreativeKarte) => void;
  onInPlan: (c: CreativeKarte, adsetId: string) => void;
  onNeueKampagne: (c: CreativeKarte) => void;
}) {
  return (
    <aside aria-label="Zur Freigabe" className="lg:sticky lg:top-4 lg:max-h-[calc(100dvh-3.5rem-2rem)] lg:self-start lg:overflow-y-auto">
      <h3 className="flex items-baseline justify-between border-b border-slate-200 pb-2 text-sm font-semibold text-slate-900">
        Zur Freigabe <span className="text-xs font-normal tabular-nums text-slate-500">{freigaben.length}</span>
      </h3>
      {freigaben.length ? (
        <>
          <p className="mt-2 text-xs text-slate-500">In ein Ad Set rechts ziehen. Beim Ablegen wird das Creative freigegeben und als geplante Anzeige angelegt.</p>
          <ul className="mt-3 space-y-2">
            {freigaben.map((c) => (
              <FreigabeKarte key={c.id} c={c} planAdsets={planAdsets} onOeffnen={onOeffnen} onInPlan={onInPlan} onNeueKampagne={onNeueKampagne} />
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-4 flex items-start gap-2 text-sm text-slate-500">
          <Inbox className="mt-0.5 size-4 shrink-0" aria-hidden /> Nichts wartet auf Freigabe.
        </p>
      )}
    </aside>
  );
}

function FreigabeKarte({
  c,
  planAdsets,
  onOeffnen,
  onInPlan,
  onNeueKampagne,
}: {
  c: CreativeKarte;
  planAdsets: { id: string; text: string }[];
  onOeffnen: (c: CreativeKarte) => void;
  onInPlan: (c: CreativeKarte, adsetId: string) => void;
  onNeueKampagne: (c: CreativeKarte) => void;
}) {
  const [zieht, setZieht] = useState(false);
  const st = freigabeStatus(c);
  const hook = c.hook || c.headline || null;
  return (
    <li
      draggable
      onDragStart={(ev) => {
        ev.dataTransfer.setData(ZIEH_TYP, c.id);
        ev.dataTransfer.setData("text/plain", c.name || c.id);
        ev.dataTransfer.effectAllowed = "copy";
        setZieht(true);
      }}
      onDragEnd={() => setZieht(false)}
      className={cn("rounded-lg border border-slate-200 bg-white transition-opacity", zieht && "opacity-50")}
    >
      <div className="flex gap-2.5 p-2">
        <GripVertical className="mt-1 size-4 shrink-0 cursor-grab text-slate-400" aria-hidden />
        <button type="button" onClick={() => onOeffnen(c)} className="flex min-w-0 flex-1 gap-2.5 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500">
          <span className="relative shrink-0">
            {c.bildUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={c.bildUrl} alt="" draggable={false} className="h-[4.5rem] w-14 rounded bg-slate-100 object-cover" />
            ) : (
              <span className="block h-[4.5rem] w-14 rounded bg-slate-100" />
            )}
            {c.mediaType === "video" && <Play className="absolute left-1 top-1 size-3 fill-white text-white drop-shadow" aria-label="Video" />}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-xs font-medium text-slate-800">{c.name || "Creative"}</span>
            {hook && <span className="mt-0.5 line-clamp-2 block text-xs leading-snug text-slate-600">{zitat(hook)}</span>}
            {st && <span className="mt-1 block text-[11px] text-slate-500">{st.text}</span>}
          </span>
        </button>
      </div>
      <div className="border-t border-slate-100 px-2 py-1.5">
        <label className="sr-only" htmlFor={`in-plan-${c.id}`}>
          {c.name || "Creative"} in den Plan legen
        </label>
        <select
          id={`in-plan-${c.id}`}
          value=""
          onChange={(ev) => {
            const v = ev.target.value;
            if (v === "__neu") onNeueKampagne(c);
            else if (v) onInPlan(c, v);
          }}
          className="h-8 w-full rounded-md bg-transparent px-1 text-xs text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"
        >
          <option value="">In den Plan legen …</option>
          {planAdsets.map((s) => (
            <option key={s.id} value={s.id}>
              {s.text}
            </option>
          ))}
          <option value="__neu">Neue Entwurfs-Kampagne</option>
        </select>
      </div>
    </li>
  );
}
