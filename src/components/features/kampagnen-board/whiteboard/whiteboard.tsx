"use client";

/**
 * WHITEBOARD · die Fläche im Reiter „Board“.
 *
 * Absicht: Du willst alle Anzeigen eines Kunden auf einen Blick beurteilen (live, geplant, beendet, zur Freigabe,
 * Vorbilder), Hooks und Creatives schnell bewerten und Freigaben in einem Zug erledigen. Zahlen stehen in der Liste,
 * hier geht es um die Anzeigen selbst. Struktur wie in Meta: Bereich, Kampagne, Ad Set, Anzeige.
 *
 * Verschieben ändert nur die Position, nie den Status. Status ändern nur ausdrückliche Knöpfe.
 *
 * Klick oder Enter auf eine Karte öffnet die Detailansicht (Sales Letter, Zielseite mit Funnel, Bewertung,
 * Kommentare, Technik); die Pfeile blättern im selben Bereich. Der Bereich „Funnel“ zeigt je Zielseite den Weg von
 * den Anzeigen bis zum Kauf.
 */

import "@xyflow/react/dist/style.css";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Background, BackgroundVariant, MiniMap, Panel, ReactFlow, ReactFlowProvider, useReactFlow, useViewport, type NodeChange } from "@xyflow/react";
import { AlertTriangle, Check, Loader2, Maximize, Minus, Plus, StickyNote, Type } from "lucide-react";
import { toast } from "sonner";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { BoardAnsicht, FunnelAnsicht, KampagneAnsicht, Vorbild } from "@/types/kampagnen-board";
import { BEREICHE, type Bereich, type CreativeKarte, type KartePosition, type KartenTyp } from "@/types/whiteboard";
import { AnzeigeDetail, type DetailEintrag } from "../anzeige-detail";
import { FunnelSchritteDialog } from "../funnel";
import { BoardKontext, useBoard } from "../kontext";
import { AnzeigeDialog } from "../plan-dialoge";
import type { KampagnenBoard } from "../use-kampagnen-board";
import { UebernehmenDialog } from "../vorbilder";
import { creativeVertreter, eintragSchluessel, zeilenBauen, type AnzeigeEintrag } from "./eintraege";
import { IdeePlanenDialog } from "./idee-planen";
import { KNOTEN_TYPEN, kampagneSchluessel, type WbKnoten } from "./knoten";
import { KommentarPanel } from "./kommentar-panel";
import { BEREICH, FUNNEL, GROESSE, einpassen, freierRasterPlatz, funnelBreite, layoutRechnen, rahmenLayout, umschliessend, type BoardLayout, type Element, type Platz, type RahmenLayout } from "./layout";
import { type Filter, type KommentarZiel, WbKontext, type WbKontextWert } from "./teile";
import type { WhiteboardZustand, WbSpeicherStand } from "./use-whiteboard";

const MIN_ZOOM = 0.03;
const MAX_ZOOM = 1.5;

const FILTER: readonly (readonly [Filter, string, string])[] = [
  ["alle", "Alle", "Alle Anzeigen, Creatives und Vorbilder"],
  ["unbewertet", "Nur unbewertete", "Was du noch nicht bei Creative und Hook bewertet hast"],
  ["hook_stark", "Hook stark", "Hook im Schnitt des Teams stark (ab 2,5 von 3)"],
  ["hook_schwach", "Hook schwach", "Hook im Schnitt des Teams schwach (bis 1,5 von 3)"],
];

// ─────────────── Struktur aus den Daten ───────────────

interface Struktur {
  elemente: Element[];
  rahmen: Map<string, { k: KampagneAnsicht; bereich: Bereich; layout: RahmenLayout; kompakt: boolean }>;
  creatives: CreativeKarte[];
  vorbilder: Vorbild[];
  zettel: KartePosition[];
  funnels: FunnelAnsicht[];
  zeilen: Record<Bereich, string>;
  leer: Record<Bereich, string | null>;
  /** Alles, was man bewerten kann: Anzeigen, Creatives, Vorbilder */
  bewertbar: string[];
  /** Was die Detailansicht öffnen kann: Einträge (Anzeigen, Sammelkarten) und Creatives zur Freigabe, nach Schlüssel */
  details: Map<string, DetailEintrag>;
  /** Reihenfolge je Bereich zum Blättern in der Detailansicht */
  reihe: Map<string, string[]>;
  /** Anzeigen-Schlüssel (AnzeigeAnsicht.key) zu ihrem Eintrag auf der Fläche */
  eintragVon: Map<string, string>;
}

const STATUS_REIHE: Record<string, number> = { live: 0, pausiert: 1 };
const VORBILD_REIHE: Record<Vorbild["status"], number> = { gemerkt: 0, in_plan: 1, nachgebaut: 2, verworfen: 3 };

/** Freigegeben, aber noch nicht hochgeladen (der Server liefert hochgeladene nicht mehr) */
export function istFreigegeben(c: CreativeKarte): boolean {
  return c.approvalStatus === "approved";
}

function mehrzahl(n: number, eins: string, viele: string) {
  return `${n} ${n === 1 ? eins : viele}`;
}

function strukturBauen(
  ansicht: BoardAnsicht,
  vergangenheit: KampagneAnsicht[],
  freigaben: CreativeKarte[],
  karten: Map<string, KartePosition>,
  aufgeklappt: ReadonlySet<string>,
): Struktur {
  const benutzt = new Set<string>();
  const nehmen = (liste: KampagneAnsicht[]) =>
    liste.filter((k) => {
      const s = kampagneSchluessel(k);
      if (benutzt.has(s)) return false;
      benutzt.add(s);
      return true;
    });

  const live = nehmen(ansicht.kampagnen.filter((k) => k.status === "live" || k.status === "pausiert").sort((a, b) => STATUS_REIHE[a.status] - STATUS_REIHE[b.status]));
  const geplant = nehmen(ansicht.kampagnen.filter((k) => k.status === "entwurf" || k.status === "geplant"));
  // Beendet: Plan-Kampagnen zuerst (sie tragen den Plan), dann das Konto; doppelte Meta-Kampagnen nur einmal
  const archiv = ansicht.kampagnen.filter((k) => k.status === "archiviert");
  const metaGesehen = new Set<string>();
  const vergangen = nehmen(
    [...archiv.filter((k) => k.quelle === "plan"), ...vergangenheit, ...archiv.filter((k) => k.quelle === "konto")].filter((k) => {
      const m = k.meta?.campaignId;
      if (!m) return true;
      if (metaGesehen.has(m)) return false;
      metaGesehen.add(m);
      return true;
    })
  );

  const rahmen: Struktur["rahmen"] = new Map();
  const elemente: Element[] = [];
  const bewertbar: string[] = [];
  const details = new Map<string, DetailEintrag>();
  const reihe = new Map<string, string[]>();
  const eintragVon = new Map<string, string>();

  // Freigabe: erst was wartet, dann freigegeben (wie die Gruppen auf der Fläche)
  const creatives = [...freigaben].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
  for (const c of creatives) {
    elemente.push({ schluessel: `creative:${c.id}`, typ: "creative", bereich: "freigabe", gruppe: istFreigegeben(c) ? 1 : 0, ...GROESSE.creative });
    bewertbar.push(`creative:${c.id}`);
    details.set(`creative:${c.id}`, { art: "creative", c });
  }
  reihe.set("freigabe", [...creatives.filter((c) => !istFreigegeben(c)), ...creatives.filter(istFreigegeben)].map((c) => `creative:${c.id}`));
  const wartend = creatives.filter((c) => !istFreigegeben(c)).length;

  const eintragMerken = (e: AnzeigeEintrag) => {
    details.set(e.key, { art: "anzeige", e });
    for (const m of e.abo?.mitglieder ?? [{ a: e.a }]) if (!eintragVon.has(m.a.key)) eintragVon.set(m.a.key, e.key);
  };
  const rahmenAnlegen = (liste: KampagneAnsicht[], bereich: Bereich) => {
    const keys: string[] = [];
    for (const k of liste) {
      const s = kampagneSchluessel(k);
      // Beendete Kampagnen stehen zugeklappt: eine Reihe Creatives, der Rest über die Detailansicht
      const kompakt = bereich === "vergangenheit" && !aufgeklappt.has(s);
      const layout = rahmenLayout(k, kompakt);
      rahmen.set(s, { k, bereich, layout, kompakt });
      elemente.push({ schluessel: s, typ: "kampagne", bereich, b: layout.b, h: layout.h });
      if (kompakt) {
        const { einzig, vertreterVon } = creativeVertreter(zeilenBauen(k).flatMap((z) => z.eintraege));
        for (const e of einzig) {
          details.set(e.key, { art: "anzeige", e });
          keys.push(e.key);
          bewertbar.push(eintragSchluessel(e));
        }
        for (const z of zeilenBauen(k))
          for (const e of z.eintraege)
            for (const m of e.abo?.mitglieder ?? [{ a: e.a }]) if (!eintragVon.has(m.a.key)) eintragVon.set(m.a.key, vertreterVon.get(e.key) ?? e.key);
        continue;
      }
      for (const z of layout.zeilen)
        for (const e of z.zeile.eintraege) {
          eintragMerken(e);
          keys.push(e.key);
          bewertbar.push(eintragSchluessel(e));
        }
    }
    reihe.set(bereich, keys);
  };
  rahmenAnlegen(live, "live");
  rahmenAnlegen(geplant, "geplant");
  rahmenAnlegen(vergangen, "vergangenheit");

  const zettel = [...karten.values()].filter((k) => k.typ === "idee" || k.typ === "notiz").sort((a, b) => a.schluessel.localeCompare(b.schluessel));
  for (const z of zettel) elemente.push({ schluessel: z.schluessel, typ: z.typ as "idee" | "notiz", bereich: z.typ === "idee" ? "ideen" : null, ...GROESSE[z.typ as "idee" | "notiz"] });

  const vorbilder = ansicht.vorbilder
    .filter((v) => v.status !== "verworfen")
    .sort((a, b) => VORBILD_REIHE[a.status] - VORBILD_REIHE[b.status] || b.gemerktAm.localeCompare(a.gemerktAm) || a.id.localeCompare(b.id));
  for (const v of vorbilder) {
    elemente.push({ schluessel: `vorbild:${v.id}`, typ: "vorbild", bereich: "inspiration", ...GROESSE.vorbild });
    bewertbar.push(`vorbild:${v.id}`);
  }

  // Funnels: je Zielseite eine Zeile, ohne eigene Position. Auf der Fläche nur Zielseiten mit laufenden oder geplanten
  // Anzeigen oder mit Schritten im Plan; ältere stehen im Reiter Liste. Ohne aktuelle Zielseite alle.
  const alleFunnels = ansicht.funnels ?? [];
  const aktuell = alleFunnels.filter((f) => f.planId || f.schritte.length || f.anzeigen.some((a) => a.status === "live" || a.status === "geplant" || a.status === "entwurf"));
  const funnels = aktuell.length ? aktuell : alleFunnels;
  const aeltere = alleFunnels.length - funnels.length;
  for (const f of funnels) elemente.push({ schluessel: `funnel:${f.schluessel}`, typ: "funnel", bereich: "funnel", b: funnelBreite(f.schritte.length), h: FUNNEL.h });

  const anzeigen = (l: KampagneAnsicht[]) => l.reduce((s, k) => s + k.adsets.reduce((t, x) => t + x.anzeigen.length, 0), 0);
  const stapelZeile = (l: KampagneAnsicht[], eins: string, viele: string) => (l.length ? `${mehrzahl(l.length, eins, viele)}, ${mehrzahl(anzeigen(l), "Anzeige", "Anzeigen")}` : "keine Kampagne");
  const ideen = zettel.filter((z) => z.typ === "idee").length;
  const zeilen: Record<Bereich, string> = {
    freigabe: creatives.length ? `${wartend} ${wartend === 1 ? "wartet" : "warten"} auf Freigabe, ${creatives.length - wartend} freigegeben` : "nichts offen",
    live: stapelZeile(live, "Kampagne", "Kampagnen"),
    geplant: stapelZeile(geplant, "Kampagne", "Kampagnen"),
    funnel: funnels.length ? `${mehrzahl(funnels.length, "Zielseite", "Zielseiten")} mit laufenden oder geplanten Anzeigen${aeltere ? `, ${aeltere} ältere in der Liste` : ""}` : "noch keine Zielseite",
    vergangenheit: stapelZeile(vergangen, "beendete Kampagne", "beendete Kampagnen"),
    ideen: ideen ? mehrzahl(ideen, "Zettel", "Zettel") : "noch kein Zettel",
    inspiration: vorbilder.length ? mehrzahl(vorbilder.length, "Vorbild", "Vorbilder") : "noch kein Vorbild",
  };
  const leer: Record<Bereich, string | null> = {
    freigabe: creatives.length ? null : "Nichts wartet auf Freigabe. Neue Creatives aus der Produktion landen hier.",
    funnel: funnels.length ? null : "Sobald Anzeigen eine Zielseite haben, steht hier ihr Weg bis zum Kauf.",
    live: live.length ? null : "Im Konto läuft gerade keine Kampagne.",
    geplant: geplant.length ? null : "Nichts geplant. Eine Idee über „Planen“ in den Plan holen oder in der Liste eine Kampagne anlegen.",
    vergangenheit: vergangen.length ? null : "Noch keine beendete Kampagne im Konto.",
    ideen: ideen ? null : "Doppelklick auf die freie Fläche oder „Idee“ oben links legt einen Zettel an.",
    inspiration: vorbilder.length ? null : "Vorbilder aus der Ad Library merkst du in der Liste unter „Vorbilder“.",
  };

  return { elemente, rahmen, creatives, vorbilder, zettel, funnels, zeilen, leer, bewertbar, details, reihe, eintragVon };
}

function knotenBauen(s: Struktur, layout: BoardLayout, imPlan: Map<string, string[]>): WbKnoten[] {
  const knoten: WbKnoten[] = [];
  for (const b of BEREICHE) {
    const p = layout.bereiche[b];
    knoten.push({
      id: `bereich:${b}`,
      type: "bereich",
      position: { x: p.x, y: p.y },
      width: p.b,
      height: p.h,
      draggable: false,
      selectable: false,
      zIndex: 0,
      data: { bereich: b, zeile: s.zeilen[b], leerText: s.leer[b], minB: p.minB, minH: p.minH, gruppen: p.gruppen },
    });
  }
  const platz = (id: string): Platz => layout.elemente.get(id)!;
  for (const [id, r] of s.rahmen) {
    const p = platz(id);
    knoten.push({ id, type: "kampagne", position: { x: p.x, y: p.y }, width: r.layout.b, height: r.layout.h, draggable: false, selectable: false, zIndex: 1, data: { k: r.k, bereich: r.bereich, layout: r.layout, schluessel: id, kompakt: r.kompakt } });
  }
  for (const f of s.funnels) {
    const id = `funnel:${f.schluessel}`;
    const p = platz(id);
    const eintraege = [...new Set(f.anzeigen.map((a) => s.eintragVon.get(a.key)).filter((x): x is string => !!x))];
    knoten.push({ id, type: "funnel", position: { x: p.x, y: p.y }, width: p.b, height: p.h, draggable: false, selectable: false, zIndex: 1, data: { f, eintraege } });
  }
  for (const c of s.creatives) {
    const id = `creative:${c.id}`;
    const p = platz(id);
    knoten.push({ id, type: "creative", position: { x: p.x, y: p.y }, width: p.b, height: p.h, zIndex: 2, data: { c } });
  }
  for (const v of s.vorbilder) {
    const id = `vorbild:${v.id}`;
    const p = platz(id);
    knoten.push({ id, type: "vorbild", position: { x: p.x, y: p.y }, width: p.b, height: p.h, zIndex: 2, data: { v, imPlan: imPlan.get(v.id) ?? [] } });
  }
  for (const z of s.zettel) {
    const p = platz(z.schluessel);
    knoten.push({
      id: z.schluessel,
      type: z.typ as "idee" | "notiz",
      position: { x: p.x, y: p.y },
      width: p.b,
      height: p.h,
      zIndex: 3,
      data: { karte: z, inhalt: z.inhalt ?? { titel: "", text: "" } },
    });
  }
  return knoten;
}

function typVon(schluessel: string): KartenTyp {
  const p = schluessel.split(":")[0];
  if (p === "plan-k" || p === "meta-k") return "kampagne";
  if (p === "bereich" || p === "idee" || p === "notiz" || p === "creative" || p === "vorbild") return p;
  return "kampagne";
}

// ─────────────── Komponente ───────────────

export function Whiteboard({ board, ansicht, wb }: { board: KampagnenBoard; ansicht: BoardAnsicht; wb: WhiteboardZustand }) {
  return (
    <BoardKontext board={board} ansicht={ansicht} planen={false}>
      <ReactFlowProvider>
        <Flaeche wb={wb} />
      </ReactFlowProvider>
    </BoardKontext>
  );
}

/** Nächster Vorfahre, der senkrecht scrollt (im Dashboard das `main`), sonst null für das Fenster */
function scrollVorfahre(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if (o === "auto" || o === "scroll") return p;
  }
  return null;
}

/**
 * Die Fläche füllt den Rest des ersten Bildschirms (mindestens 440 px). Direkt am Element gesetzt, ohne Zustand,
 * damit React Flow beim ersten Einpassen schon die richtige Höhe misst.
 */
function useRestHoehe(ref: React.RefObject<HTMLDivElement | null>, min = 440) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const scroller = scrollVorfahre(el);
    const setzen = () => {
      const obenSicht = scroller ? scroller.getBoundingClientRect().top : 0;
      const versatz = scroller ? scroller.scrollTop : window.scrollY;
      const oben = el.getBoundingClientRect().top - obenSicht + versatz;
      const sicht = scroller ? scroller.clientHeight : window.innerHeight;
      // Auf kleinen Schirmen liegt die Fläche unter dem Kopf: dann gut drei Viertel des Schirms, Rest zum Zurückscrollen
      el.style.height = `${Math.max(min, Math.round(sicht * 0.72), Math.round(sicht - oben - 16))}px`;
    };
    setzen();
    window.addEventListener("resize", setzen);
    return () => window.removeEventListener("resize", setzen);
  }, [ref, min]);
}

type Temp = Record<string, { position?: { x: number; y: number }; dragging?: boolean; selected?: boolean; width?: number; height?: number; measured?: { width?: number; height?: number } }>;

function Flaeche({ wb }: { wb: WhiteboardZustand }) {
  const { ansicht, doc, board } = useBoard();
  const rf = useReactFlow<WbKnoten>();
  const { resolvedTheme } = useTheme();
  const containerRef = useRef<HTMLDivElement>(null);
  useRestHoehe(containerRef);
  const [bereit, setBereit] = useState(false);
  const [filter, setFilter] = useState<Filter>("alle");
  // Aufgeklappte beendete Kampagnen, je Kunde in diesem Browser gemerkt
  const speicherSchluessel = `wb-aufgeklappt:${ansicht.client.id}`;
  const [aufgeklappt, setAufgeklappt] = useState<ReadonlySet<string>>(() => {
    try {
      return new Set<string>(JSON.parse(localStorage.getItem(speicherSchluessel) ?? "[]"));
    } catch {
      return new Set<string>();
    }
  });
  const strukturUmschalten = useCallback(
    (schluessel: string) =>
      setAufgeklappt((alt) => {
        const neu = new Set(alt);
        if (neu.has(schluessel)) neu.delete(schluessel);
        else neu.add(schluessel);
        try {
          localStorage.setItem(speicherSchluessel, JSON.stringify([...neu]));
        } catch {}
        return neu;
      }),
    [speicherSchluessel]
  );
  const [auswahlRoh, setAuswahl] = useState<Set<string>>(() => new Set());
  const [panel, setPanel] = useState<KommentarZiel | null>(null);
  const [planenFuer, setPlanenFuer] = useState<string | null>(null);
  const [uebernehmen, setUebernehmen] = useState<string | null>(null);
  const [anzeigeDialog, setAnzeigeDialog] = useState<{ adsetId: string; anzeigeId: string } | null>(null);
  const [detail, setDetail] = useState<{ key: string; liste: string[] } | null>(null);
  const [funnelDialog, setFunnelDialog] = useState<FunnelAnsicht | null>(null);
  const [neuerZettel, setNeuerZettel] = useState<string | null>(null);
  const [temp, setTemp] = useState<Temp>({});
  const [sammelFrage, setSammelFrage] = useState(false);
  const [sammelLaeuft, setSammelLaeuft] = useState(false);

  const { karten, vergangenheit, freigaben, vormerken, bewertung, gemerkteAnsicht } = wb;

  const struktur = useMemo(() => strukturBauen(ansicht, vergangenheit, freigaben, karten, aufgeklappt), [ansicht, vergangenheit, freigaben, karten, aufgeklappt]);
  const layout = useMemo(() => layoutRechnen(struktur.elemente, karten), [struktur, karten]);
  const imPlan = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const k of doc.kampagnen) for (const s of k.adsets) for (const a of s.anzeigen) if (a.vorbildId) m.set(a.vorbildId, [...(m.get(a.vorbildId) ?? []), a.kennung]);
    return m;
  }, [doc]);
  const basis = useMemo(() => knotenBauen(struktur, layout, imPlan), [struktur, layout, imPlan]);
  const nodes = useMemo(() => basis.map((n) => (temp[n.id] ? ({ ...n, ...temp[n.id] } as WbKnoten) : n)), [basis, temp]);

  // Auswählen und Sammelfreigabe nur für Creatives, die noch auf Freigabe warten
  const freigabeIds = useMemo(() => struktur.creatives.filter((c) => !istFreigegeben(c)).map((c) => c.id), [struktur]);
  const auswahl = useMemo(() => new Set([...auswahlRoh].filter((id) => freigabeIds.includes(id))), [auswahlRoh, freigabeIds]);

  // ─────────────── Positionen ───────────────

  const positionFuer = useCallback(
    (id: string, x: number, y: number): KartePosition => {
      const alt = karten.get(id);
      return alt ? { ...alt, x: Math.round(x), y: Math.round(y) } : { schluessel: id, typ: typVon(id), x: Math.round(x), y: Math.round(y), breite: null, hoehe: null, farbe: null, inhalt: null };
    },
    [karten]
  );

  const positionenSpeichern = useCallback(
    (liste: { id: string; x: number; y: number }[]) => {
      // Funnel-Zeilen haben keine eigene Position, sie stehen immer im Bereich
      const geaendert = liste.filter((p) => !p.id.startsWith("funnel:")).filter((p) => {
        const b = basis.find((n) => n.id === p.id);
        return !b || Math.round(b.position.x) !== Math.round(p.x) || Math.round(b.position.y) !== Math.round(p.y);
      });
      vormerken(geaendert.map((p) => positionFuer(p.id, p.x, p.y)));
    },
    [basis, positionFuer, vormerken]
  );

  const onNodesChange = useCallback(
    (changes: NodeChange<WbKnoten>[]) => {
      const fertig: { id: string; x: number; y: number }[] = [];
      for (const c of changes) if (c.type === "position" && c.position && c.dragging === false) fertig.push({ id: c.id, ...c.position });
      setTemp((alt) => {
        const n: Temp = { ...alt };
        for (const c of changes) {
          if (c.type === "position" && c.position) {
            if (c.dragging) n[c.id] = { ...n[c.id], position: c.position, dragging: true };
            else {
              const rest = { ...n[c.id] };
              delete rest.position;
              delete rest.dragging;
              n[c.id] = rest;
            }
          } else if (c.type === "select") n[c.id] = { ...n[c.id], selected: c.selected };
          else if (c.type === "dimensions" && c.dimensions) {
            if (c.resizing) n[c.id] = { ...n[c.id], width: c.dimensions.width, height: c.dimensions.height };
            else if (c.resizing === false) {
              const rest = { ...n[c.id] };
              delete rest.width;
              delete rest.height;
              n[c.id] = rest;
            } else n[c.id] = { ...n[c.id], measured: c.dimensions };
          }
        }
        return n;
      });
      if (fertig.length) positionenSpeichern(fertig);
    },
    [positionenSpeichern]
  );

  const ziehenBewegen = useCallback((plaetze: Map<string, { x: number; y: number }>) => {
    setTemp((alt) => {
      const n: Temp = { ...alt };
      for (const [id, p] of plaetze) n[id] = { ...n[id], position: p, dragging: true };
      return n;
    });
  }, []);

  const ziehenEnde = useCallback(
    (plaetze: Map<string, { x: number; y: number }>) => {
      setTemp((alt) => {
        const n: Temp = { ...alt };
        for (const id of plaetze.keys()) {
          const rest = { ...n[id] };
          delete rest.position;
          delete rest.dragging;
          n[id] = rest;
        }
        return n;
      });
      positionenSpeichern([...plaetze].map(([id, p]) => ({ id, ...p })));
    },
    [positionenSpeichern]
  );

  const groesseSpeichern = useCallback(
    (id: string, p: Platz) => {
      setTemp((alt) => {
        const rest = { ...alt[id] };
        delete rest.width;
        delete rest.height;
        delete rest.position;
        return { ...alt, [id]: rest };
      });
      vormerken([{ ...positionFuer(id, p.x, p.y), breite: Math.round(p.b), hoehe: Math.round(p.h) }]);
    },
    [positionFuer, vormerken]
  );

  // ─────────────── Zettel ───────────────

  const zettelAnlegen = useCallback(
    (typ: "idee" | "notiz", mitte?: { x: number; y: number }) => {
      const g = GROESSE[typ];
      let p: Platz;
      const extra: KartePosition[] = [];
      if (mitte) p = { x: mitte.x - g.b / 2, y: mitte.y - 20, ...g };
      else if (typ === "idee") {
        const bereich = layout.bereiche.ideen;
        p = freierRasterPlatz(bereich, g, [...layout.elemente.values()]);
        // Der Ideen-Bereich wächst mit, damit der neue Zettel darin liegt
        const unten = p.y + p.h + BEREICH.rand;
        if (unten > bereich.y + bereich.h) extra.push({ ...positionFuer("bereich:ideen", bereich.x, bereich.y), breite: Math.round(bereich.b), hoehe: Math.round(unten - bereich.y) });
      } else {
        const r = containerRef.current?.getBoundingClientRect();
        const m = r ? rf.screenToFlowPosition({ x: r.left + r.width / 2, y: r.top + r.height / 2 }) : { x: 0, y: 0 };
        p = { x: m.x - g.b / 2, y: m.y - g.h / 2, ...g };
      }
      const schluessel = `${typ}:${crypto.randomUUID()}`;
      vormerken([...extra, { schluessel, typ, x: Math.round(p.x), y: Math.round(p.y), breite: null, hoehe: null, farbe: null, inhalt: { titel: "", text: "" } }]);
      setNeuerZettel(schluessel);
      if (!mitte) void rf.setCenter(p.x + g.b / 2, p.y + g.h / 2, { zoom: Math.max(rf.getZoom(), 0.9), duration: 300 });
    },
    [layout, positionFuer, rf, vormerken]
  );

  // ─────────────── Filter und Auswahl ───────────────

  const passt = useCallback(
    (s: string) => {
      if (filter === "alle") return true;
      const hook = bewertung(s, "hook");
      if (filter === "unbewertet") return !hook?.eigene || !bewertung(s, "creative")?.eigene;
      if (!hook || hook.schnitt === null) return false;
      return filter === "hook_stark" ? hook.schnitt >= 2.5 : hook.schnitt <= 1.5;
    },
    [filter, bewertung]
  );
  const passend = useMemo(() => struktur.bewertbar.filter(passt).length, [struktur, passt]);

  const auswahlUmschalten = useCallback((id: string) => {
    setAuswahl((alt) => {
      const n = new Set(alt);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }, []);

  const neuLaden = useCallback(() => void board.laden({ still: true }), [board]);

  const anzeigeOeffnen = useCallback(
    (key: string, liste?: string[]) => {
      const bereich = liste ?? [...struktur.reihe.values()].find((l) => l.includes(key)) ?? [key];
      setDetail({ key, liste: bereich });
    },
    [struktur]
  );
  const detailEintraege = useMemo(() => (detail ? detail.liste.map((k) => struktur.details.get(k)).filter((d): d is DetailEintrag => !!d) : []), [detail, struktur]);
  const detailSchliessen = useCallback(() => setDetail(null), []);

  async function sammelFreigeben() {
    const ids = [...auswahl];
    setSammelLaeuft(true);
    const r = await wb.freigeben(ids);
    setSammelLaeuft(false);
    setSammelFrage(false);
    setAuswahl((alt) => new Set([...alt].filter((id) => !r.ok.includes(id))));
    if (r.ok.length) toast.success(`${mehrzahl(r.ok.length, "Creative", "Creatives")} freigegeben${wb.freigabeLaedtHoch ? ", Upload zu Meta läuft pausiert" : ". Hochladen über „Pausiert zu Meta hochladen“."}`);
    if (r.fehler.length) toast.error(`${mehrzahl(r.fehler.length, "Creative", "Creatives")} nicht freigegeben: ${[...new Set(r.fehler.map((f) => f.fehler))].join(" ")}`);
    neuLaden();
  }

  const kontext = useMemo<WbKontextWert>(
    () => ({
      wb,
      filter,
      passt,
      kommentareOeffnen: setPanel,
      auswahl,
      auswahlUmschalten,
      auswahlSetzen: (ids) => setAuswahl(new Set(ids)),
      ideePlanen: setPlanenFuer,
      vorbildUebernehmen: setUebernehmen,
      anzeigeBearbeiten: (adsetId, anzeigeId) => setAnzeigeDialog({ adsetId, anzeigeId }),
      anzeigeOeffnen,
      aufgeklappt,
      strukturUmschalten,
      funnelBearbeiten: setFunnelDialog,
      neuerZettel,
      ziehenBewegen,
      ziehenEnde,
      groesseSpeichern,
      neuLaden,
    }),
    [wb, filter, passt, auswahl, auswahlUmschalten, anzeigeOeffnen, aufgeklappt, strukturUmschalten, neuerZettel, ziehenBewegen, ziehenEnde, groesseSpeichern, neuLaden]
  );

  // ─────────────── Anfangsansicht ───────────────

  const anfangsansicht = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const gemerkt = gemerkteAnsicht();
    if (gemerkt) {
      void rf.setViewport(gemerkt);
    } else {
      const r = umschliessend([layout.bereiche.freigabe, layout.bereiche.live]);
      if (r) void rf.setViewport(einpassen(r, el.clientWidth, el.clientHeight, MIN_ZOOM));
    }
    setBereit(true);
  }, [layout, rf, gemerkteAnsicht]);

  const planenZettel = planenFuer ? karten.get(planenFuer) : null;
  const alleGewaehlt = freigabeIds.length > 0 && freigabeIds.every((id) => auswahl.has(id));

  return (
    <WbKontext value={kontext}>
      <div className="space-y-2">
        {/* Werkzeuge der Fläche in einer Leiste: Zettel, Filter, Sammelauswahl, Speichern, Zoom */}
        <div role="toolbar" aria-label="Werkzeuge der Fläche" className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="flex gap-1">
            <Button type="button" size="sm" variant="outline" className="h-9" onClick={() => zettelAnlegen("idee")}>
              <StickyNote /> Idee
            </Button>
            <Button type="button" size="sm" variant="outline" className="h-9" onClick={() => zettelAnlegen("notiz")}>
              <Type /> Notiz
            </Button>
          </div>
          <span aria-hidden className="hidden h-6 w-px bg-slate-300 sm:block" />
          <div role="radiogroup" aria-label="Anzeigen filtern" className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
            {FILTER.map(([f, l, erklaerung]) => (
              <button
                key={f}
                type="button"
                role="radio"
                title={erklaerung}
                aria-checked={filter === f}
                onClick={() => setFilter(f)}
                className={cn(
                  "min-h-9 rounded-md px-2.5 text-[13px] font-medium text-slate-600 transition-colors hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 sm:min-h-7 sm:px-3",
                  filter === f && "bg-white text-slate-900 shadow-sm"
                )}
              >
                {l}
              </button>
            ))}
          </div>
          {filter !== "alle" && (
            <span className="text-sm tabular-nums text-slate-600" aria-live="polite">
              {passend} von {struktur.bewertbar.length} passen
            </span>
          )}
          <span className="flex-1" />
          {freigabeIds.length > 1 && (
            <Button variant="outline" size="sm" className="h-9" onClick={() => setAuswahl(alleGewaehlt ? new Set() : new Set(freigabeIds))}>
              {alleGewaehlt ? "Auswahl aufheben" : `Alle ${freigabeIds.length} zur Freigabe auswählen`}
            </Button>
          )}
          <SpeicherHinweis stand={wb.stand} onErneut={wb.erneutSpeichern} />
          <ZoomLeiste />
        </div>

        <div ref={containerRef} className="wb-flaeche relative h-[440px] w-full overflow-hidden rounded-[10px] border border-slate-300 bg-(--wb-grund) lg:h-[600px]" style={{ touchAction: "none" }}>
          {!bereit && (
            <div className="absolute inset-0 z-10 flex items-center justify-center gap-2 text-sm text-slate-600" aria-live="polite">
              <Loader2 className="size-4 animate-spin" aria-hidden /> Baue das Board …
            </div>
          )}
          <ReactFlow<WbKnoten>
            nodes={nodes}
            edges={[]}
            nodeTypes={KNOTEN_TYPEN}
            onNodesChange={onNodesChange}
            onInit={anfangsansicht}
            onMoveEnd={(_, vp) => wb.ansichtMerken(vp)}
            onDoubleClick={(e) => {
              if ((e.target as HTMLElement).classList.contains("react-flow__pane")) zettelAnlegen("idee", rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }));
            }}
            minZoom={MIN_ZOOM}
            maxZoom={MAX_ZOOM}
            panOnScroll
            zoomOnScroll={false}
            zoomOnPinch
            zoomOnDoubleClick={false}
            selectionOnDrag={false}
            nodesConnectable={false}
            nodesFocusable={false}
            edgesFocusable={false}
            deleteKeyCode={null}
            onlyRenderVisibleElements
            colorMode={resolvedTheme === "dark" ? "dark" : "light"}
            attributionPosition="top-right"
            style={{ opacity: bereit ? 1 : 0 }}
            aria-label="Kampagnen-Board als Fläche"
          >
            <Background variant={BackgroundVariant.Dots} gap={28} size={1.6} color="var(--wb-punkt)" bgColor="var(--wb-grund)" />
            <MiniMap
              position="bottom-right"
              className="!hidden sm:!block"
              pannable
              zoomable
              ariaLabel="Übersicht des Boards"
              nodeColor={(n) =>
                n.type === "bereich"
                  ? `color-mix(in srgb, var(--wb-akzent-${(n as Extract<WbKnoten, { type: "bereich" }>).data.bereich}) 22%, var(--wb-bereich))`
                  : n.type === "idee"
                    ? "var(--wb-idee)"
                    : n.type === "notiz"
                      ? "var(--wb-notiz)"
                      : n.type === "kampagne" || n.type === "funnel"
                        ? "var(--wb-rahmen)"
                        : "var(--wb-karte)"
              }
              nodeStrokeColor="var(--wb-rand)"
              nodeStrokeWidth={6}
              maskColor="var(--wb-maske)"
              bgColor="var(--wb-minimap)"
              style={{ width: 200, height: 130 }}
            />
            {auswahl.size > 0 && (
              <Panel position="bottom-center" className="!mx-2 !mb-4 sm:!mb-3">
                <div role="region" aria-label="Sammelfreigabe" className="flex max-w-[min(36rem,calc(100vw-5rem))] flex-wrap items-center gap-2 rounded-lg border border-(--wb-rand) bg-(--wb-karte) px-3 py-2 shadow-[0_10px_24px_-12px_var(--wb-schatten)]">
                  {sammelFrage ? (
                    <>
                      <p className="min-w-0 flex-1 text-sm text-(--wb-tinte)">
                        <span className="font-semibold">{mehrzahl(auswahl.size, "Creative", "Creatives")} freigeben?</span>{" "}
                        {wb.freigabeLaedtHoch ? "Sie werden pausiert zu Meta hochgeladen." : "Freigeben markiert sie als freigegeben. Hochgeladen wird erst mit „Pausiert zu Meta hochladen“."}
                      </p>
                      <Button type="button" size="sm" variant="ghost" className="h-10" disabled={sammelLaeuft} onClick={() => setSammelFrage(false)}>
                        Abbrechen
                      </Button>
                      <Button type="button" size="sm" autoFocus className="h-10 bg-slate-900 text-white hover:bg-slate-800" disabled={sammelLaeuft} onClick={() => void sammelFreigeben()}>
                        {sammelLaeuft && <Loader2 className="animate-spin" />} Ja, {auswahl.size} freigeben
                      </Button>
                    </>
                  ) : (
                    <>
                      <span className="text-sm font-medium tabular-nums text-(--wb-tinte)">{auswahl.size} ausgewählt</span>
                      <Button type="button" size="sm" variant="ghost" className="h-10" onClick={() => setAuswahl(new Set())}>
                        Aufheben
                      </Button>
                      <Button type="button" size="sm" className="h-10 bg-slate-900 text-white hover:bg-slate-800" onClick={() => setSammelFrage(true)}>
                        Ausgewählte freigeben ({auswahl.size})
                      </Button>
                    </>
                  )}
                </div>
              </Panel>
            )}
          </ReactFlow>
        </div>
        <p className="text-xs text-muted-foreground">
          <span className="hidden sm:inline">Scrollen verschiebt die Fläche, Strg und Mausrad oder zwei Finger zoomen. Klick oder Enter auf eine Anzeige öffnet sie mit dem ganzen Text, 1, 2 oder 3 bewertet den Hook. Doppelklick auf freie Fläche legt eine Idee an. Ziehen ordnet nur, der Status ändert sich nie.</span>
          <span className="sm:hidden">Ein Finger verschiebt, zwei Finger zoomen. Antippen öffnet eine Anzeige.</span>
        </p>
      </div>

      <KommentarPanel ziel={panel} onSchliessen={() => setPanel(null)} />
      {planenFuer && planenZettel && <IdeePlanenDialog schluessel={planenFuer} inhalt={planenZettel.inhalt ?? { titel: "", text: "" }} onSchliessen={() => setPlanenFuer(null)} />}
      {uebernehmen && <UebernehmenDialog id={uebernehmen} onSchliessen={() => setUebernehmen(null)} />}
      {anzeigeDialog && <AnzeigeDialog adsetId={anzeigeDialog.adsetId} anzeigeId={anzeigeDialog.anzeigeId} onSchliessen={() => setAnzeigeDialog(null)} />}
      <AnzeigeDetail
        eintraege={detailEintraege}
        aktiv={detail?.key ?? null}
        onAktiv={(key) => setDetail((d) => (d ? { ...d, key } : d))}
        onSchliessen={detailSchliessen}
        onBearbeiten={(adsetId, anzeigeId) => {
          setDetail(null);
          setAnzeigeDialog({ adsetId, anzeigeId });
        }}
      />
      {funnelDialog && <FunnelSchritteDialog f={funnelDialog} onSchliessen={() => setFunnelDialog(null)} />}
    </WbKontext>
  );
}

function ZoomLeiste() {
  const rf = useReactFlow();
  const { zoom } = useViewport();
  const knopf = "inline-flex size-9 items-center justify-center rounded-md text-slate-700 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 disabled:opacity-40";
  return (
    <div role="group" aria-label="Zoom" className="flex items-center rounded-lg border border-slate-300 bg-white">
      <button type="button" aria-label="Verkleinern" title="Verkleinern" className={knopf} disabled={zoom <= MIN_ZOOM + 0.001} onClick={() => void rf.zoomOut({ duration: 200 })}>
        <Minus className="size-4" aria-hidden />
      </button>
      <span className="w-12 text-center text-xs font-medium tabular-nums text-slate-600" aria-live="off">
        {Math.round(zoom * 100)} %
      </span>
      <button type="button" aria-label="Vergrößern" title="Vergrößern" className={knopf} disabled={zoom >= MAX_ZOOM - 0.001} onClick={() => void rf.zoomIn({ duration: 200 })}>
        <Plus className="size-4" aria-hidden />
      </button>
      <button type="button" title="Alles einpassen" className={cn(knopf, "w-auto gap-1.5 border-l border-slate-300 px-2.5 text-[13px] font-medium")} onClick={() => void rf.fitView({ duration: 300, padding: 0.05, minZoom: MIN_ZOOM })}>
        <Maximize className="size-4" aria-hidden /> <span className="hidden sm:inline">Alles einpassen</span>
      </button>
    </div>
  );
}

function SpeicherHinweis({ stand, onErneut }: { stand: WbSpeicherStand; onErneut: () => void }) {
  if (stand.art === "fehler")
    return (
      <span role="alert" className="inline-flex min-h-9 items-center gap-2 text-xs text-red-800">
        <AlertTriangle className="size-3.5 shrink-0" aria-hidden /> Board nicht gespeichert: {stand.meldung.replace(/[.\s]+$/, "")}.
        <Button size="sm" variant="outline" className="h-8" onClick={onErneut}>
          Erneut speichern
        </Button>
      </span>
    );
  return (
    <span aria-live="polite" className="inline-flex min-h-9 items-center gap-1.5 text-xs text-muted-foreground">
      {(stand.art === "laeuft" || stand.art === "wartet") && (
        <>
          <Loader2 className="size-3.5 animate-spin" aria-hidden /> Speichert …
        </>
      )}
      {stand.art === "ruhe" && stand.am && (
        <>
          <Check className="size-3.5 text-emerald-700" aria-hidden /> Board gespeichert {stand.am.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" })}
        </>
      )}
    </span>
  );
}
