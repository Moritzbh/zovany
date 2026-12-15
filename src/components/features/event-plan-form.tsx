"use client";

/**
 * EVENT-KALENDER · Plan eines Anlasses im Seitenpanel.
 *
 * Reihenfolge wie beim Planen: Entscheidung und Angebot, Ablauf in Phasen, Kampagnen mit Ad Sets und Anzeigen,
 * Aufgaben mit Termin, Rückblick. Die Kampagnen liegen im Plan des Kampagnen-Boards (dort Entwürfe wie alle anderen),
 * hier entsteht nur die Struktur. Texte, Bilder und Zielseiten pflegt man im Board.
 * Ein Speichern-Knopf für alles.
 */

import { useMemo, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { Hinweis } from "@/components/app/baukasten";
import { geldFormat, tag } from "@/components/features/werkzeuge/format";
import { plusTage, tageZwischen } from "@/config/ecom-anlaesse";
import { ABLAUF_VORLAGEN, AUFGABEN_VORLAGEN, ablaufVorlage, aufgabenVorlage } from "@/config/anlass-vorlagen";
import { kongruenzBegriffeVorschlag } from "@/lib/event-kalender-logik";
import type {
  Anlass,
  AnlassAufgabe,
  AnlassEingabeRoh,
  AnlassKampagne,
  AnlassPhase,
  AnlassVorlage,
  BrandCreative,
  BrandDaten,
  CreativeSchwellen,
  Entscheidung,
  KongruenzBegriffe,
  KongruenzSeite,
  ProduktRabatt,
  RabattRegel,
} from "@/types/event-kalender";
import { ENTSCHEIDUNGEN, ENTSCHEIDUNG_LABEL } from "@/types/event-kalender";
import { Dazu, Teil, VorlagenWahl, Weg, alsText, feld, neueId, zahl } from "@/components/features/event-plan/bausteine";
import { Rabattmatrix } from "@/components/features/event-plan/rabattmatrix";
import { Kongruenz } from "@/components/features/event-plan/kongruenz";
import { Creatives } from "@/components/features/event-plan/creatives";

type KampagneEdit = Omit<AnlassKampagne, "budgetTag"> & { budgetTag: string };
type PhaseEdit = Omit<AnlassPhase, "budgetTag" | "botschaft"> & { budgetTag: string; botschaft: string };

const BUCKET_LABEL = { umsatz: "Umsatz", testing: "Testing", sonstiges: "Sonstiges" } as const;

// ── Entscheidung: nur eine getroffene Entscheidung ist dunkel, „Offen“ bleibt leise ──

const GEWAEHLT: Record<Entscheidung, string> = {
  offen: "bg-slate-100 text-slate-700",
  dabei: "bg-slate-900 text-white",
  auslassen: "bg-slate-200 text-slate-700",
};

export function EntscheidungWahl({ label, wert, onWahl }: { label: string; wert: Entscheidung; onWahl: (e: Entscheidung) => void }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
      {ENTSCHEIDUNGEN.map((e) => (
        <button
          key={e}
          type="button"
          aria-pressed={wert === e}
          onClick={() => onWahl(e)}
          className={cn(
            "h-9 rounded-md px-3 text-[13px] transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400",
            wert === e ? GEWAEHLT[e] : "text-slate-500 hover:bg-slate-50 hover:text-slate-900",
          )}
        >
          {ENTSCHEIDUNG_LABEL[e]}
        </button>
      ))}
    </div>
  );
}

// ── Zeitleiste: Phasen maßstäblich zwischen erstem und letztem Tag, Termin des Anlasses als Marke ──

function Zeitleiste({ phasen, termin, heute }: { phasen: PhaseEdit[]; termin: string; heute: string }) {
  const gueltig = phasen.filter((p) => p.von && p.bis && p.bis >= p.von);
  if (gueltig.length === 0) return null;
  const start = gueltig.reduce((a, p) => (p.von < a ? p.von : a), gueltig[0].von);
  const endeRoh = gueltig.reduce((a, p) => (p.bis > a ? p.bis : a), gueltig[0].bis);
  const ende = termin > endeRoh ? termin : endeRoh;
  const gesamt = tageZwischen(start, ende) + 1;
  const pos = (t: string) => (tageZwischen(start, t) / gesamt) * 100;
  const breite = (p: PhaseEdit) => ((tageZwischen(p.von, p.bis) + 1) / gesamt) * 100;
  const zeigeHeute = heute >= start && heute <= ende;
  return (
    <div className="mb-5" role="img" aria-label={`Ablauf vom ${tag(start)} bis ${tag(ende)} in ${gueltig.length} Phasen`}>
      <div className="relative h-7 rounded-md bg-slate-100">
        {gueltig.map((p, i) => (
          <div
            key={p.id}
            title={`${p.name}: ${tag(p.von)} bis ${tag(p.bis)}`}
            className={cn("absolute inset-y-0 overflow-hidden rounded-md px-2 text-[11px] leading-7 text-white", i % 2 === 0 ? "bg-slate-800" : "bg-slate-500")}
            style={{ left: `${pos(p.von)}%`, width: `${breite(p)}%` }}
          >
            <span className="block truncate">{p.name}</span>
          </div>
        ))}
        {termin >= start && <div className="absolute -inset-y-1 w-0.5 bg-amber-500" style={{ left: `${pos(termin)}%` }} title={`Termin ${tag(termin)}`} />}
        {zeigeHeute && <div className="absolute -inset-y-1 w-px bg-red-500" style={{ left: `${pos(heute)}%` }} title="Heute" />}
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] tabular-nums text-slate-500">
        <span>{tag(start)}</span>
        <span>
          {gesamt} Tage, Termin gelb{zeigeHeute ? ", heute rot" : ""}
        </span>
        <span>{tag(ende)}</span>
      </div>
    </div>
  );
}

// ── Formular ──

export function AnlassPlanForm({
  anlass,
  vorlage,
  heute,
  waehrung,
  brand,
  clientId,
  beschaeftigt,
  onSpeichern,
  onLoeschen,
}: {
  anlass?: Anlass;
  vorlage?: AnlassVorlage;
  heute: string;
  waehrung: string;
  brand: BrandDaten;
  clientId: string;
  beschaeftigt: boolean;
  onSpeichern: (e: AnlassEingabeRoh) => void;
  onLoeschen?: () => void;
}) {
  const neu = !anlass;
  const eigen = neu || anlass.eigen;
  const geld = useMemo(() => geldFormat(waehrung), [waehrung]);

  const [name, setName] = useState(anlass?.name ?? vorlage?.name ?? "");
  const [von, setVon] = useState(anlass?.von ?? "");
  const [bis, setBis] = useState(anlass && anlass.bis !== anlass.von ? anlass.bis : "");
  const [kaufanlass, setKaufanlass] = useState(anlass?.kaufanlass ?? vorlage?.kaufanlass ?? "");
  const [entscheidung, setEntscheidung] = useState<Entscheidung>(anlass?.entscheidung ?? "dabei");
  const [angebot, setAngebot] = useState(anlass?.angebot ?? "");
  const [angebotVon, setAngebotVon] = useState(anlass && anlass.angebotVon !== anlass.von ? anlass.angebotVon : "");
  const [angebotBis, setAngebotBis] = useState(anlass && anlass.angebotBis !== anlass.bis ? anlass.angebotBis : "");
  const [vorlauf, setVorlauf] = useState(anlass ? String(anlass.vorlaufTage) : "21");
  const [notiz, setNotiz] = useState(anlass?.notiz ?? "");
  const [budgetGesamt, setBudgetGesamt] = useState(alsText(anlass?.plan.budgetGesamt ?? null));
  const [ziel, setZiel] = useState(anlass?.plan.ziel ?? "");
  const [ergebnis, setErgebnis] = useState(anlass?.plan.ergebnis ?? "");
  const [learning, setLearning] = useState(anlass?.plan.learning ?? "");
  const [phasen, setPhasen] = useState<PhaseEdit[]>(() => (anlass?.plan.phasen ?? []).map((p) => ({ ...p, botschaft: p.botschaft ?? "", budgetTag: alsText(p.budgetTag) })));
  const [aufgaben, setAufgaben] = useState<AnlassAufgabe[]>(() => anlass?.plan.aufgaben ?? []);
  const [kampagnen, setKampagnen] = useState<KampagneEdit[]>(() => (anlass?.kampagnen ?? []).map((k) => ({ ...k, budgetTag: alsText(k.budgetTag) })));
  const [kampagnenGeaendert, setKampagnenGeaendert] = useState(false);
  const [rabattRegel, setRabattRegel] = useState<RabattRegel | null>(anlass?.plan.rabattRegel ?? null);
  const [rabatte, setRabatte] = useState<ProduktRabatt[]>(anlass?.plan.rabatte ?? []);
  const [schwellen, setSchwellen] = useState<CreativeSchwellen | null>(anlass?.plan.schwellen ?? null);
  const [kongruenzBegriffe, setKongruenzBegriffe] = useState<KongruenzBegriffe | null>(anlass?.plan.kongruenz.begriffe ?? null);
  const [kongruenzSeiten, setKongruenzSeiten] = useState<KongruenzSeite[]>(anlass?.plan.kongruenz.seiten ?? []);
  const [vorlagenNotiz, setVorlagenNotiz] = useState<{ ablauf: string | null; aufgaben: string | null }>({ ablauf: null, aufgaben: null });
  const [fehler, setFehler] = useState<string | null>(null);

  // Fenster, auf das sich die Vorlagen beziehen
  const termin = eigen ? von : (anlass?.von ?? "");
  const terminBis = eigen ? bis || von : (anlass?.bis ?? "");
  const start = angebotVon || termin;
  const schluss = angebotBis || terminBis || start;
  const vorlaufTage = Number.isInteger(Number(vorlauf)) && Number(vorlauf) >= 0 ? Number(vorlauf) : 21;

  const aenderKampagnen = (f: (k: KampagneEdit[]) => KampagneEdit[]) => {
    setKampagnen(f);
    setKampagnenGeaendert(true);
  };
  const aenderKampagne = (id: string, teil: Partial<KampagneEdit>) => aenderKampagnen((l) => l.map((k) => (k.id === id ? { ...k, ...teil } : k)));
  const aenderSet = (kid: string, sid: string, f: (s: KampagneEdit["adsets"][number]) => KampagneEdit["adsets"][number]) =>
    aenderKampagnen((l) => l.map((k) => (k.id === kid ? { ...k, adsets: k.adsets.map((s) => (s.id === sid ? f(s) : s)) } : k)));

  const fenster = () => (start ? { start, ende: schluss || start, vorlaufTage } : null);

  function ablaufEinfuegen(schluessel: string) {
    const v = ablaufVorlage(schluessel);
    const f = fenster();
    if (!v) return;
    if (!f) return setFehler("Erst den Termin setzen, dann lässt sich ein Ablauf einfügen");
    setFehler(null);
    setPhasen((l) => [...l, ...v.phasen(f).map((p) => ({ id: neueId("ph"), name: p.name, von: p.von, bis: p.bis, botschaft: p.botschaft, budgetTag: "" }))]);
    setVorlagenNotiz((n) => ({ ...n, ablauf: `${v.name}: ${v.quelle}` }));
  }

  function aufgabenEinfuegen(schluessel: string) {
    const v = aufgabenVorlage(schluessel);
    const f = fenster();
    if (!v) return;
    if (!f) return setFehler("Erst den Termin setzen, dann lassen sich Aufgaben einfügen");
    setFehler(null);
    setAufgaben((l) => {
      const vorhanden = new Set(l.map((a) => a.text.trim().toLowerCase()));
      return [...l, ...v.aufgaben(f).filter((a) => !vorhanden.has(a.text.toLowerCase())).map((a) => ({ id: neueId("au"), text: a.text, faellig: a.faellig, erledigt: false }))];
    });
    setVorlagenNotiz((n) => ({ ...n, aufgaben: `${v.name}: ${v.quelle}` }));
  }

  // Kongruenz: Begriffe aus dem Anlass, solange die Brand nichts anderes eingetragen hat
  const anlassName = anlass?.name ?? name;
  const begriffe = kongruenzBegriffe ?? kongruenzBegriffeVorschlag(anlassName || "Sale", angebot.trim() || null, schluss || heute);
  const zielseitenAusKampagnen = useMemo(() => [...new Set((anlass?.kampagnen ?? []).flatMap((k) => k.zielseiten))], [anlass]);

  // Winner mit Label des Anlasses als geplante Anzeige
  const labelText = `${anlassName || "Anlass"}-Label`;
  const geplanteWinner = useMemo(() => {
    const ids = new Set<string>();
    for (const c of brand.creatives) if (kampagnen.some((k) => k.adsets.some((s) => s.anzeigen.some((a) => a.name.includes(labelText) && a.name.startsWith(c.name))))) ids.add(c.adId);
    return ids;
  }, [brand.creatives, kampagnen, labelText]);

  function winnerPlanen(c: BrandCreative) {
    const kampagnenName = `Winner mit ${labelText}`;
    aenderKampagnen((l) => {
      let ziel = l.find((k) => k.name === kampagnenName);
      let liste = l;
      if (!ziel) {
        ziel = { id: neueId("ka"), name: kampagnenName, bucket: "umsatz", status: "entwurf", budgetTag: "", zweck: "Bewährte Anzeigen mit Sticker, Timer oder neuem CTA für den Anlass", phaseId: null, inMeta: false, zielseiten: [], adsets: [] };
        liste = [...l, ziel];
      }
      const setName = "Recycelte Winner";
      const anzeige = { id: neueId("ad"), kennung: c.kennung ? `${c.kennung}-${(anlassName || "A").replace(/[^A-Za-z0-9]+/g, "").slice(0, 6)}` : "", name: `${c.name} (${labelText})`, winkel: c.winkel ?? "" };
      return liste.map((k) => {
        if (k.id !== ziel!.id) return k;
        const set = k.adsets.find((x) => x.name === setName);
        return set
          ? { ...k, adsets: k.adsets.map((x) => (x.id === set.id ? { ...x, anzeigen: [...x.anzeigen, anzeige] } : x)) }
          : { ...k, adsets: [...k.adsets, { id: neueId("as"), name: setName, stufe: "product aware und most aware", anzeigen: [anzeige] }] };
      });
    });
  }

  const summeTag = kampagnen.reduce((a, k) => a + (zahl(k.budgetTag) ?? 0), 0);
  const erledigt = aufgaben.filter((a) => a.erledigt).length;

  function absenden(e: React.FormEvent) {
    e.preventDefault();
    setFehler(null);
    if (eigen && !name.trim()) return setFehler("Name fehlt");
    if (eigen && !von) return setFehler("Termin fehlt");
    if (eigen && bis && bis < von) return setFehler("Das Ende liegt vor dem Start");
    if (angebotVon && angebotBis && angebotBis < angebotVon) return setFehler("Das Angebot endet vor seinem Start");
    const tage = Number(vorlauf);
    if (!Number.isInteger(tage) || tage < 0 || tage > 365) return setFehler("Vorlauf in ganzen Tagen zwischen 0 und 365");
    for (const p of phasen) {
      if (!p.name.trim()) return setFehler("Eine Phase hat keinen Namen");
      if (!p.von || !p.bis) return setFehler(`Phase ${p.name}: Start und Ende fehlen`);
      if (p.bis < p.von) return setFehler(`Phase ${p.name} endet vor ihrem Start`);
    }
    if (aufgaben.some((a) => !a.text.trim())) return setFehler("Eine Aufgabe hat keinen Text");
    for (const k of kampagnen) {
      if (!k.name.trim()) return setFehler("Eine Kampagne hat keinen Namen");
      for (const s of k.adsets) {
        if (!s.name.trim()) return setFehler(`Kampagne ${k.name}: ein Ad Set hat keinen Namen`);
        if (s.anzeigen.some((a) => !a.name.trim())) return setFehler(`Ad Set ${s.name}: eine Anzeige hat keinen Namen`);
      }
    }
    const phasenIds = new Set(phasen.map((p) => p.id));
    onSpeichern({
      ...(eigen ? { name: name.trim(), von, bis: bis || null, kaufanlass: kaufanlass.trim() || null } : {}),
      entscheidung,
      angebot: angebot.trim() || null,
      angebotVon: angebotVon || null,
      angebotBis: angebotBis || null,
      vorlaufTage: tage,
      notiz: notiz.trim() || null,
      plan: {
        phasen: phasen.map((p) => ({ id: p.id, name: p.name.trim(), von: p.von, bis: p.bis, botschaft: p.botschaft.trim() || null, budgetTag: zahl(p.budgetTag) })),
        aufgaben: aufgaben.map((a) => ({ ...a, text: a.text.trim() })),
        budgetGesamt: zahl(budgetGesamt),
        ziel: ziel.trim() || null,
        ergebnis: ergebnis.trim() || null,
        learning: learning.trim() || null,
        rabattRegel,
        rabatte,
        schwellen,
        kongruenz: { begriffe: kongruenzBegriffe, seiten: kongruenzSeiten },
      },
      // Kampagnen nur mitschicken, wenn sie angefasst wurden: das schont den Plan des Boards
      ...(kampagnenGeaendert
        ? {
            kampagnen: kampagnen.map((k) => ({
              id: k.id,
              name: k.name.trim(),
              bucket: k.bucket,
              budgetTag: zahl(k.budgetTag),
              zweck: k.zweck.trim(),
              phaseId: k.phaseId && phasenIds.has(k.phaseId) ? k.phaseId : null,
              adsets: k.adsets.map((s) => ({
                id: s.id,
                name: s.name.trim(),
                stufe: s.stufe.trim(),
                anzeigen: s.anzeigen.map((a) => ({ id: a.id, kennung: a.kennung.trim(), name: a.name.trim(), winkel: a.winkel.trim() })),
              })),
            })),
          }
        : {}),
    });
  }

  const zeigeRueckblick = !!anlass && (anlass.laeuft || anlass.vorbei || !!ergebnis || !!learning);

  return (
    <form onSubmit={absenden} className="space-y-7">
      {!eigen && anlass && (
        <div className="space-y-1 text-[13px] leading-relaxed text-slate-600">
          {anlass.kaufanlass && <p>{anlass.kaufanlass}</p>}
          {anlass.terminHinweis && <p className="text-slate-500">{anlass.terminHinweis}</p>}
        </div>
      )}

      {anlass?.vorjahr && (
        <div className="rounded-lg bg-slate-50 px-4 py-3 text-[13px] leading-relaxed text-slate-700">
          <p className="font-medium text-slate-900">
            {anlass.vorjahr.jahr}: {ENTSCHEIDUNG_LABEL[anlass.vorjahr.entscheidung]}
            {anlass.vorjahr.angebot ? `, ${anlass.vorjahr.angebot}` : ""}
          </p>
          {anlass.vorjahr.ergebnis && <p className="mt-1">Ergebnis: {anlass.vorjahr.ergebnis}</p>}
          {anlass.vorjahr.learning && <p className="mt-1">Learning: {anlass.vorjahr.learning}</p>}
        </div>
      )}

      {eigen && (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="ek-name">Name</Label>
            <Input id="ek-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoComplete="off" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="ek-von">Termin</Label>
              <Input id="ek-von" type="date" value={von} onChange={(e) => setVon(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ek-bis">Bis (bei mehreren Tagen)</Label>
              <Input id="ek-bis" type="date" value={bis} min={von || undefined} onChange={(e) => setBis(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ek-kaufanlass">Warum Kunden jetzt kaufen</Label>
            <Input id="ek-kaufanlass" value={kaufanlass} onChange={(e) => setKaufanlass(e.target.value)} maxLength={300} autoComplete="off" />
          </div>
        </div>
      )}

      <div className="space-y-4">
        <div className="space-y-1.5">
          <p className="text-[13px] font-medium text-slate-900">Entscheidung</p>
          <EntscheidungWahl label="Entscheidung" wert={entscheidung} onWahl={setEntscheidung} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ek-angebot">Angebot</Label>
          <Input id="ek-angebot" value={angebot} onChange={(e) => setAngebot(e.target.value)} maxLength={500} placeholder="Zum Beispiel Bundle mit Zugabe" autoComplete="off" />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="ek-avon">Angebot startet</Label>
            <Input id="ek-avon" type="date" value={angebotVon} onChange={(e) => setAngebotVon(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ek-abis">Angebot endet</Label>
            <Input id="ek-abis" type="date" value={angebotBis} min={angebotVon || undefined} onChange={(e) => setAngebotBis(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ek-vorlauf">Vorlauf in Tagen</Label>
            <Input id="ek-vorlauf" type="number" inputMode="numeric" min={0} max={365} value={vorlauf} onChange={(e) => setVorlauf(e.target.value)} />
          </div>
        </div>
        <Hinweis>Ohne eigenes Fenster läuft das Angebot am Termin selbst. Der Vorlauf zählt rückwärts vom Start des Angebots.</Hinweis>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="ek-budget">Budget gesamt in {waehrung}</Label>
            <Input id="ek-budget" inputMode="decimal" value={budgetGesamt} onChange={(e) => setBudgetGesamt(e.target.value)} autoComplete="off" />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="ek-ziel">Ziel</Label>
            <Input id="ek-ziel" value={ziel} onChange={(e) => setZiel(e.target.value)} maxLength={300} placeholder="Woran ihr messt, ob es sich gelohnt hat" autoComplete="off" />
          </div>
        </div>
      </div>

      <Rabattmatrix brand={brand} waehrung={waehrung} regel={rabattRegel} rabatte={rabatte} onRegel={setRabattRegel} onRabatte={setRabatte} />

      <Teil
        titel="Ablauf"
        text={vorlagenNotiz.ablauf ? `Vorlage ${vorlagenNotiz.ablauf}. Alles frei änderbar.` : "Die Phasen des Anlasses mit Botschaft und Tagesbudget. Vorlagen sind Startpunkte, keine Regeln."}
        aktionen={<VorlagenWahl label="Vorlage einfügen" vorlagen={ABLAUF_VORLAGEN} onWahl={ablaufEinfuegen} />}
      >
        <Zeitleiste phasen={phasen} termin={termin} heute={heute} />
        {phasen.length > 0 && (
          <ul className="@container space-y-3">
            {phasen.map((p, i) => {
              const setze = (teil: Partial<PhaseEdit>) => setPhasen((l) => l.map((x) => (x.id === p.id ? { ...x, ...teil } : x)));
              return (
                <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-2 border-b border-slate-100 pb-3">
                  <div className="grid grid-cols-2 gap-2 @xl:grid-cols-[minmax(0,1.4fr)_9.5rem_9.5rem_7rem]">
                    <Input aria-label={`Name der Phase ${i + 1}`} className={cn(feld, "col-span-2 @xl:col-span-1")} value={p.name} onChange={(e) => setze({ name: e.target.value })} maxLength={80} />
                    <Input aria-label={`Start der Phase ${p.name}`} className={feld} type="date" value={p.von} onChange={(e) => setze({ von: e.target.value })} />
                    <Input aria-label={`Ende der Phase ${p.name}`} className={feld} type="date" value={p.bis} min={p.von || undefined} onChange={(e) => setze({ bis: e.target.value })} />
                    <Input
                      aria-label={`Tagesbudget der Phase ${p.name} in ${waehrung}`}
                      className={cn(feld, "col-span-2 text-right tabular-nums @xl:col-span-1")}
                      inputMode="decimal"
                      placeholder={`${waehrung} am Tag`}
                      value={p.budgetTag}
                      onChange={(e) => setze({ budgetTag: e.target.value })}
                    />
                    <Input
                      aria-label={`Botschaft der Phase ${p.name}`}
                      className={cn(feld, "col-span-2 @xl:col-span-4")}
                      placeholder="Botschaft dieser Phase"
                      value={p.botschaft}
                      onChange={(e) => setze({ botschaft: e.target.value })}
                      maxLength={500}
                    />
                  </div>
                  <Weg label={`Phase ${p.name} entfernen`} onClick={() => setPhasen((l) => l.filter((x) => x.id !== p.id))} />
                </li>
              );
            })}
          </ul>
        )}
        <div className="mt-2">
          <Dazu
            onClick={() => {
              const letzte = phasen[phasen.length - 1];
              const ab = letzte?.bis ? plusTage(letzte.bis, 1) : start;
              setPhasen((l) => [...l, { id: neueId("ph"), name: "", von: ab, bis: ab, botschaft: "", budgetTag: "" }]);
            }}
          >
            Phase
          </Dazu>
        </div>
      </Teil>

      <Creatives brand={brand} waehrung={waehrung} schwellen={schwellen} onSchwellen={setSchwellen} onPlanen={winnerPlanen} geplant={geplanteWinner} />

      <Teil
        titel="Kampagnen"
        text={
          <>
            Die Struktur für diesen Anlass. Sie steht als Entwurf im{" "}
            <Link href="/kampagnen-board" className="font-medium text-slate-700 underline underline-offset-4 hover:text-slate-900">
              Kampagnen-Board
            </Link>
            , dort kommen Texte, Bilder und Zielseiten dazu.
          </>
        }
      >
        {kampagnen.length > 0 && (
          <ul className="@container space-y-5">
            {kampagnen.map((k) => (
              <li key={k.id} className="border-b border-slate-100 pb-4">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2">
                  <div className="grid grid-cols-2 gap-2 @xl:grid-cols-[minmax(0,1.6fr)_8rem_7rem_10rem]">
                    <Input aria-label="Name der Kampagne" className={cn(feld, "col-span-2 font-medium @xl:col-span-1")} placeholder="Name der Kampagne" value={k.name} onChange={(e) => aenderKampagne(k.id, { name: e.target.value })} maxLength={160} />
                    <select
                      aria-label={`Art der Kampagne ${k.name}`}
                      value={k.bucket}
                      onChange={(e) => aenderKampagne(k.id, { bucket: e.target.value as KampagneEdit["bucket"] })}
                      className={cn(feld, "rounded-md border border-slate-200 bg-white px-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300")}
                    >
                      {(Object.keys(BUCKET_LABEL) as (keyof typeof BUCKET_LABEL)[]).map((b) => (
                        <option key={b} value={b}>
                          {BUCKET_LABEL[b]}
                        </option>
                      ))}
                    </select>
                    <Input
                      aria-label={`Tagesbudget der Kampagne ${k.name} in ${waehrung}`}
                      className={cn(feld, "text-right tabular-nums")}
                      inputMode="decimal"
                      placeholder={`${waehrung} am Tag`}
                      value={k.budgetTag}
                      onChange={(e) => aenderKampagne(k.id, { budgetTag: e.target.value })}
                    />
                    <select
                      aria-label={`Phase der Kampagne ${k.name}`}
                      value={k.phaseId ?? ""}
                      onChange={(e) => aenderKampagne(k.id, { phaseId: e.target.value || null })}
                      className={cn(feld, "col-span-2 rounded-md border border-slate-200 bg-white px-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300 @xl:col-span-1")}
                    >
                      <option value="">Ganzer Anlass</option>
                      {phasen
                        .filter((p) => p.name.trim())
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                    </select>
                    <Input
                      aria-label={`Zweck der Kampagne ${k.name}`}
                      className={cn(feld, "col-span-2 @xl:col-span-4")}
                      placeholder="Wofür diese Kampagne da ist"
                      value={k.zweck}
                      onChange={(e) => aenderKampagne(k.id, { zweck: e.target.value })}
                      maxLength={500}
                    />
                  </div>
                  {k.inMeta ? <span className="self-start pt-2 text-[11px] text-slate-500">in Meta</span> : <Weg label={`Kampagne ${k.name} entfernen`} onClick={() => aenderKampagnen((l) => l.filter((x) => x.id !== k.id))} />}
                </div>

                <ul className="mt-3 space-y-3 border-l border-slate-200 pl-4">
                  {k.adsets.map((s) => (
                    <li key={s.id}>
                      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2">
                        <div className="grid grid-cols-1 gap-2 @xl:grid-cols-2">
                          <Input aria-label="Name des Ad Sets" className={feld} placeholder="Ad Set" value={s.name} onChange={(e) => aenderSet(k.id, s.id, (x) => ({ ...x, name: e.target.value }))} maxLength={160} />
                          <Input aria-label={`Zielgruppe oder Stufe des Ad Sets ${s.name}`} className={feld} placeholder="Zielgruppe oder Stufe" value={s.stufe} onChange={(e) => aenderSet(k.id, s.id, (x) => ({ ...x, stufe: e.target.value }))} maxLength={200} />
                        </div>
                        <Weg label={`Ad Set ${s.name} entfernen`} onClick={() => aenderKampagne(k.id, { adsets: k.adsets.filter((x) => x.id !== s.id) })} />
                      </div>
                      <ul className="mt-2 space-y-2 border-l border-slate-200 pl-4">
                        {s.anzeigen.map((a) => {
                          const setze = (teil: Partial<typeof a>) => aenderSet(k.id, s.id, (x) => ({ ...x, anzeigen: x.anzeigen.map((y) => (y.id === a.id ? { ...y, ...teil } : y)) }));
                          return (
                            <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2">
                              <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-2 @xl:grid-cols-[6rem_minmax(0,1fr)_minmax(0,1fr)]">
                                <Input aria-label="Kennung der Anzeige" className={cn(feld, "tabular-nums")} placeholder="Kennung" value={a.kennung} onChange={(e) => setze({ kennung: e.target.value })} maxLength={60} />
                                <Input aria-label="Name der Anzeige" className={feld} placeholder="Anzeige" value={a.name} onChange={(e) => setze({ name: e.target.value })} maxLength={160} />
                                <Input aria-label={`Winkel der Anzeige ${a.name}`} className={cn(feld, "col-span-2 @xl:col-span-1")} placeholder="Winkel" value={a.winkel} onChange={(e) => setze({ winkel: e.target.value })} maxLength={200} />
                              </div>
                              <Weg label={`Anzeige ${a.name} entfernen`} onClick={() => aenderSet(k.id, s.id, (x) => ({ ...x, anzeigen: x.anzeigen.filter((y) => y.id !== a.id) }))} />
                            </li>
                          );
                        })}
                        <li>
                          <Dazu onClick={() => aenderSet(k.id, s.id, (x) => ({ ...x, anzeigen: [...x.anzeigen, { id: neueId("ad"), kennung: "", name: "", winkel: "" }] }))}>Anzeige</Dazu>
                        </li>
                      </ul>
                    </li>
                  ))}
                  <li>
                    <Dazu onClick={() => aenderKampagne(k.id, { adsets: [...k.adsets, { id: neueId("as"), name: "", stufe: "", anzeigen: [] }] })}>Ad Set</Dazu>
                  </li>
                </ul>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <Dazu onClick={() => aenderKampagnen((l) => [...l, { id: neueId("ka"), name: "", bucket: "umsatz", status: "entwurf", budgetTag: "", zweck: "", phaseId: null, inMeta: false, zielseiten: [], adsets: [] }])}>Kampagne</Dazu>
          {summeTag > 0 && (
            <p className="text-[12px] tabular-nums text-slate-600">
              Summe der Tagesbudgets {geld(summeTag)}
              {zahl(budgetGesamt) !== null && start && schluss && (
                <span className="text-slate-500">
                  , über {tageZwischen(start, schluss) + 1} Tage Angebot {geld(summeTag * (tageZwischen(start, schluss) + 1))} von {geld(zahl(budgetGesamt))}
                </span>
              )}
            </p>
          )}
        </div>
      </Teil>

      <Kongruenz clientId={clientId} ausKampagnen={zielseitenAusKampagnen} begriffe={begriffe} seiten={kongruenzSeiten} onBegriffe={setKongruenzBegriffe} onSeiten={setKongruenzSeiten} />

      <Teil
        titel="Aufgaben"
        text={aufgaben.length ? `${erledigt} von ${aufgaben.length} erledigt.${vorlagenNotiz.aufgaben ? ` Vorlage ${vorlagenNotiz.aufgaben}.` : ""}` : "Was bis wann fertig sein muss. Vorlagen lassen sich mehrfach einfügen, Doppeltes wird übersprungen."}
        aktionen={<VorlagenWahl label="Vorlage einfügen" vorlagen={AUFGABEN_VORLAGEN} onWahl={aufgabenEinfuegen} />}
      >
        {aufgaben.length > 0 && (
          <ul className="space-y-2">
            {aufgaben.map((a) => {
              const setze = (teil: Partial<AnlassAufgabe>) => setAufgaben((l) => l.map((x) => (x.id === a.id ? { ...x, ...teil } : x)));
              const ueber = !a.erledigt && !!a.faellig && a.faellig < heute;
              return (
                <li key={a.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 sm:grid-cols-[auto_minmax(0,1fr)_9.5rem_auto]">
                  <label className="flex h-9 w-9 cursor-pointer items-center justify-center">
                    <input type="checkbox" checked={a.erledigt} onChange={(e) => setze({ erledigt: e.target.checked })} className="h-4 w-4 accent-slate-900" aria-label={`${a.text || "Aufgabe"} erledigt`} />
                  </label>
                  <Input aria-label="Aufgabe" className={cn(feld, a.erledigt && "text-slate-400 line-through")} value={a.text} onChange={(e) => setze({ text: e.target.value })} maxLength={200} />
                  <Input
                    aria-label={`Fällig: ${a.text}`}
                    className={cn(feld, "col-start-2 sm:col-start-auto", ueber && "border-amber-500 text-amber-900")}
                    type="date"
                    value={a.faellig ?? ""}
                    onChange={(e) => setze({ faellig: e.target.value || null })}
                  />
                  <span className="row-start-1 col-start-3 sm:row-start-auto sm:col-start-auto">
                    <Weg label={`Aufgabe ${a.text} entfernen`} onClick={() => setAufgaben((l) => l.filter((x) => x.id !== a.id))} />
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <div className="mt-2">
          <Dazu onClick={() => setAufgaben((l) => [...l, { id: neueId("au"), text: "", faellig: null, erledigt: false }])}>Aufgabe</Dazu>
        </div>
      </Teil>

      {zeigeRueckblick && (
        <Teil titel="Rückblick" text="Steht im nächsten Jahr beim selben Anlass oben im Plan.">
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="ek-ergebnis">Ergebnis</Label>
              <Textarea id="ek-ergebnis" value={ergebnis} onChange={(e) => setErgebnis(e.target.value)} maxLength={2000} rows={3} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ek-learning">Learning</Label>
              <Textarea id="ek-learning" value={learning} onChange={(e) => setLearning(e.target.value)} maxLength={2000} rows={3} />
            </div>
          </div>
        </Teil>
      )}

      <Teil titel="Notiz">
        <Textarea aria-label="Notiz" value={notiz} onChange={(e) => setNotiz(e.target.value)} maxLength={2000} rows={3} />
      </Teil>

      <div className="sticky bottom-0 -mx-5 -mb-5 flex flex-wrap items-center gap-3 border-t border-slate-200 bg-white px-5 py-3">
        <Button type="submit" disabled={beschaeftigt}>
          {beschaeftigt && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />} {neu ? "Anlass anlegen" : "Plan speichern"}
        </Button>
        {onLoeschen && anlass && (anlass.eigen || anlass.entscheidung !== "offen" || anlass.angebot || anlass.notiz || anlass.plan.phasen.length > 0 || anlass.plan.aufgaben.length > 0 || anlass.plan.rabatte.length > 0 || anlass.kampagnen.length > 0) && (
          <Button type="button" variant="ghost" disabled={beschaeftigt} onClick={onLoeschen}>
            {anlass.eigen ? "Anlass löschen" : "Zurücksetzen"}
          </Button>
        )}
        {fehler && (
          <p role="alert" className="text-[13px] text-red-700">
            {fehler}
          </p>
        )}
      </div>
    </form>
  );
}
