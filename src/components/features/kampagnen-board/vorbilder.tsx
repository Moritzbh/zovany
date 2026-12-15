"use client";

/**
 * KAMPAGNEN-BOARD · Vorbilder: Merkliste von Anzeigen aus der Ad Library, die man nachbauen will.
 * „Vorbild merken“ legt über den Server an (POST, erhöht die Plan-Version). „In den Plan übernehmen“ legt in einem
 * gewählten Ad Set eine Anzeige als Entwurf an und setzt das Vorbild auf „im Plan“.
 */

import { useState } from "react";
import { BookmarkPlus, ExternalLink, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { VORBILD_STATUS, type PlanAnzeige, type Vorbild } from "@/types/kampagnen-board";
import { Abschnitt, Auswahl, BearbeitenKnopf, Bild, BildFeld, Feld, LoeschenKnopf, Pill, type PillTon, Textfeld } from "./bausteine";
import { DialogRahmen } from "./dialog-rahmen";
import { useBoard } from "./kontext";
import { entfernen, kennungVorschlagen, neueId } from "./plan-ansicht";
import { zitat } from "./whiteboard/eintraege";

type VorbildStatus = (typeof VORBILD_STATUS)[number];
const STATUS_LABEL: Record<VorbildStatus, string> = { gemerkt: "gemerkt", in_plan: "im Plan", nachgebaut: "nachgebaut", verworfen: "verworfen" };
const STATUS_TON: Record<VorbildStatus, PillTon> = { gemerkt: "neutral", in_plan: "plan", nachgebaut: "live", verworfen: "leise" };
const QUELLE: Record<Vorbild["quelle"], string> = { ad_library: "Ad Library", radar: "aus dem Radar", link: "Link" };
const REIHE: Record<VorbildStatus, number> = { gemerkt: 0, in_plan: 1, nachgebaut: 2, verworfen: 3 };

export function Vorbilder() {
  const { ansicht } = useBoard();
  const [merken, setMerken] = useState(false);
  const [verworfeneZeigen, setVerworfeneZeigen] = useState(false);
  const [bearbeiten, setBearbeiten] = useState<string | null>(null);
  const [uebernehmen, setUebernehmen] = useState<string | null>(null);

  const alle = [...ansicht.vorbilder].sort((a, b) => REIHE[a.status] - REIHE[b.status] || b.gemerktAm.localeCompare(a.gemerktAm));
  const verworfen = alle.filter((v) => v.status === "verworfen").length;
  const sichtbar = verworfeneZeigen ? alle : alle.filter((v) => v.status !== "verworfen");

  return (
    <Abschnitt
      id="vorbilder"
      titel="Vorbilder"
      aufklappbar
      kurz={alle.length ? `${alle.filter((v) => v.status === "gemerkt").length} gemerkt, noch nicht im Plan` : "noch keine"}
      beschreibung="Anzeigen aus der Ad Library, die du nachbauen willst. Übernehmen legt eine Anzeige als Entwurf im Plan an."
      aktionen={
        <>
          {verworfen > 0 && (
            <Button variant="ghost" size="sm" onClick={() => setVerworfeneZeigen((x) => !x)}>
              {verworfeneZeigen ? "Verworfene ausblenden" : `Verworfene zeigen (${verworfen})`}
            </Button>
          )}
          <Button size="sm" onClick={() => setMerken(true)}>
            <BookmarkPlus /> Vorbild merken
          </Button>
        </>
      }
    >
      {sichtbar.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-6 text-sm text-muted-foreground">
          {alle.length ? "Nur verworfene Vorbilder." : "Noch nichts gemerkt. Einen Link aus der Ad Library einfügen oder im Radar an einer Anzeige „Als Vorbild merken“ wählen."}
        </p>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] gap-3">
          {sichtbar.map((v) => (
            <VorbildKarte key={v.id} v={v} onBearbeiten={() => setBearbeiten(v.id)} onUebernehmen={() => setUebernehmen(v.id)} />
          ))}
        </div>
      )}
      {merken && <MerkenDialog onSchliessen={() => setMerken(false)} />}
      {bearbeiten && <BearbeitenDialog id={bearbeiten} onSchliessen={() => setBearbeiten(null)} />}
      {uebernehmen && <UebernehmenDialog id={uebernehmen} onSchliessen={() => setUebernehmen(null)} />}
    </Abschnitt>
  );
}

function VorbildKarte({ v, onBearbeiten, onUebernehmen }: { v: Vorbild; onBearbeiten: () => void; onUebernehmen: () => void }) {
  const { planen, aendern, doc } = useBoard();
  const imPlan = doc.kampagnen.flatMap((k) => k.adsets.flatMap((s) => s.anzeigen)).filter((a) => a.vorbildId === v.id);

  return (
    <article className={cn("flex min-w-0 flex-row overflow-hidden rounded-xl border bg-white sm:flex-col", v.status === "verworfen" && "opacity-70")}>
      <Bild url={v.bildUrl ?? null} alt={`Vorbild von ${v.seite || "unbekannt"}`} className="aspect-square w-24 shrink-0 self-start border-r sm:w-full sm:self-auto sm:border-r-0 sm:border-b" />
      <div className="flex min-w-0 flex-1 flex-col gap-2 p-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <h3 className="min-w-0 font-semibold text-slate-900 [overflow-wrap:anywhere]">{v.seite || "Seite unbekannt"}</h3>
          <Pill ton={STATUS_TON[v.status]}>{STATUS_LABEL[v.status]}</Pill>
        </div>
        <p className="text-xs text-muted-foreground">
          {QUELLE[v.quelle]}
          {v.aktivTage !== null && v.aktivTage !== undefined ? `, läuft seit ${v.aktivTage} ${v.aktivTage === 1 ? "Tag" : "Tagen"}` : ""}
        </p>
        {v.angle && (
          <p className="text-xs">
            <span className="text-muted-foreground">Angle </span>
            <span className="font-medium text-slate-900">{v.angle}</span>
          </p>
        )}
        {v.hook && <p className="text-xs text-slate-700 [overflow-wrap:anywhere]">{zitat(v.hook)}</p>}
        {v.notiz && <p className="whitespace-pre-wrap text-xs text-muted-foreground [overflow-wrap:anywhere]">{v.notiz}</p>}
        {imPlan.length > 0 && <p className="text-xs text-slate-700">Im Plan als {imPlan.map((a) => a.kennung).join(", ")}</p>}
        <a href={v.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-8 items-center gap-1 text-xs font-medium text-indigo-700 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300">
          In der Ad Library öffnen <ExternalLink className="size-3" aria-hidden />
        </a>
        <div className="mt-auto flex flex-wrap items-center gap-2 border-t pt-2">
          <Auswahl<VorbildStatus>
            aria-label={`Status von ${v.seite || "Vorbild"}`}
            value={v.status}
            onChange={(s) => aendern(`Vorbild ${STATUS_LABEL[s]}`, (d) => { const x = d.vorbilder.find((y) => y.id === v.id); if (x) x.status = s; })}
            optionen={VORBILD_STATUS.map((s) => [s, STATUS_LABEL[s]] as const)}
            className="h-11 w-auto min-w-0 flex-1 text-xs sm:h-8"
          />
          {(v.status === "gemerkt" || v.status === "verworfen") && (
            <Button size="sm" variant="outline" className="h-11 sm:h-8" onClick={onUebernehmen}>
              <Plus /> In den Plan
            </Button>
          )}
          {planen && (
            <div className="flex w-full items-center justify-end">
              <BearbeitenKnopf label="Vorbild bearbeiten" onClick={onBearbeiten} />
              <LoeschenKnopf was="Vorbild" onLoeschen={() => aendern("Vorbild gelöscht", (d) => { entfernen(d.vorbilder, v.id); for (const k of d.kampagnen) for (const s of k.adsets) for (const a of s.anzeigen) if (a.vorbildId === v.id) a.vorbildId = null; })} />
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

function MerkenDialog({ onSchliessen }: { onSchliessen: () => void }) {
  const { board } = useBoard();
  const [url, setUrl] = useState("");
  const [notiz, setNotiz] = useState("");
  const [bild, setBild] = useState<{ bildId: string; url: string } | null>(null);
  return (
    <DialogRahmen
      offen
      onSchliessen={onSchliessen}
      titel="Vorbild merken"
      beschreibung="Link aus der Meta Ad Library einfügen. Bild und Notiz sind optional."
      speichernText="Merken"
      onSpeichern={async () => {
        const u = url.trim();
        if (!u) return "Bitte den Link zur Anzeige einfügen.";
        if (!/^https?:\/\//i.test(u)) return "Der Link muss mit https:// beginnen.";
        await board.vorbildMerken({ url: u, ...(notiz.trim() ? { notiz: notiz.trim() } : {}), ...(bild ? { bildId: bild.bildId } : {}) });
        toast.success("Vorbild gemerkt");
      }}
    >
      <Feld label="Link zur Anzeige" hinweis="z. B. https://www.facebook.com/ads/library/?id=9000000000000011">
        {(id) => <Input id={id} type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.facebook.com/ads/library/?id=" autoFocus />}
      </Feld>
      <BildFeld label="Bild (optional)" url={bild?.url ?? null} hochladen={board.bildHochladen} onHochgeladen={setBild} onEntfernen={() => setBild(null)} />
      <Feld label="Notiz">{(id) => <Textfeld id={id} value={notiz} onChange={(e) => setNotiz(e.target.value)} rows={3} placeholder="Was daran nachbauen, was anders machen" />}</Feld>
    </DialogRahmen>
  );
}

function BearbeitenDialog({ id, onSchliessen }: { id: string; onSchliessen: () => void }) {
  const { doc, aendernDialog, board } = useBoard();
  const vorhanden = doc.vorbilder.find((v) => v.id === id);
  const [v, setV] = useState<Vorbild | null>(() => (vorhanden ? structuredClone(vorhanden) : null));
  if (!v) return null;
  const set = <K extends keyof Vorbild>(k: K, w: Vorbild[K]) => setV((x) => (x ? { ...x, [k]: w } : x));
  return (
    <DialogRahmen
      offen
      onSchliessen={onSchliessen}
      titel="Vorbild bearbeiten"
      onSpeichern={() => {
        if (!/^https?:\/\//i.test(v.url.trim())) return "Der Link muss mit https:// beginnen.";
        const fertig: Vorbild = { ...v, url: v.url.trim(), seite: v.seite.trim(), angle: v.angle?.trim() || undefined, hook: v.hook?.trim() || undefined, headline: v.headline?.trim() || undefined, notiz: v.notiz.trim() };
        return aendernDialog("Vorbild geändert", (d) => {
          const i = d.vorbilder.findIndex((x) => x.id === fertig.id);
          if (i >= 0) d.vorbilder[i] = fertig;
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Feld label="Seite">{(fid) => <Input id={fid} value={v.seite} onChange={(e) => set("seite", e.target.value)} placeholder="Muster Akustik" />}</Feld>
        <Feld label="Link">{(fid) => <Input id={fid} type="url" value={v.url} onChange={(e) => set("url", e.target.value)} />}</Feld>
        <Feld label="Angle">{(fid) => <Input id={fid} value={v.angle ?? ""} onChange={(e) => set("angle", e.target.value)} />}</Feld>
        <Feld label="Headline">{(fid) => <Input id={fid} value={v.headline ?? ""} onChange={(e) => set("headline", e.target.value)} />}</Feld>
      </div>
      <Feld label="Hook">{(fid) => <Input id={fid} value={v.hook ?? ""} onChange={(e) => set("hook", e.target.value)} />}</Feld>
      <BildFeld label="Bild" url={v.bildUrl ?? null} hochladen={board.bildHochladen} onHochgeladen={({ bildId, url }) => setV((x) => (x ? { ...x, bildId, bildUrl: url } : x))} onEntfernen={() => setV((x) => (x ? { ...x, bildId: null, bildUrl: null } : x))} />
      <Feld label="Notiz">{(fid) => <Textfeld id={fid} value={v.notiz} onChange={(e) => set("notiz", e.target.value)} rows={3} />}</Feld>
    </DialogRahmen>
  );
}

export function UebernehmenDialog({ id, onSchliessen }: { id: string; onSchliessen: () => void }) {
  const { doc, aendernDialog, ansicht } = useBoard();
  const v = doc.vorbilder.find((x) => x.id === id);
  const adsets = doc.kampagnen.flatMap((k) => k.adsets.map((s) => ({ id: s.id, label: `${k.name}, ${s.name}`, zielseite: s.zielseite })));
  const [adsetId, setAdsetId] = useState(adsets[0]?.id ?? "");
  const [kennung, setKennung] = useState(() => kennungVorschlagen(doc, ansicht.client.name));
  // Name nach Namensschema: Kennung vorne, dann „ · “ und worum es geht
  const [name, setName] = useState(() => (v ? `${kennung} · ${(v.hook || v.angle || (v.seite ? `Nachbau ${v.seite}` : "Nachbau")).slice(0, 60)}` : ""));
  const [winkel, setWinkel] = useState(v?.angle ?? "");
  const [headline, setHeadline] = useState(v?.headline ?? "");
  if (!v) return null;

  return (
    <DialogRahmen
      offen
      onSchliessen={onSchliessen}
      titel="In den Plan übernehmen"
      beschreibung={`Legt eine Anzeige als Entwurf an, mit ${v.seite || "diesem Vorbild"} als Vorbild.`}
      speichernText="Als Entwurf anlegen"
      onSpeichern={() => {
        if (!adsetId) return "Erst ein Ad Set im Plan anlegen, dann übernehmen.";
        const k = kennung.trim();
        if (!k || /\s/.test(k)) return "Bitte eine Kennung ohne Leerzeichen eintragen, z. B. HE-12.";
        const doppelt = doc.kampagnen.flatMap((x) => x.adsets.flatMap((s) => s.anzeigen)).find((a) => a.kennung.trim().toLowerCase() === k.toLowerCase());
        if (doppelt) return `Die Kennung ${k} hat schon die Anzeige „${doppelt.name}“.`;
        if (!name.trim()) return "Die Anzeige braucht einen Namen.";
        const ziel = adsets.find((s) => s.id === adsetId);
        const anzeige: PlanAnzeige = {
          id: neueId(),
          kennung: k,
          name: name.trim(),
          status: "entwurf",
          winkel: winkel.trim(),
          headline: headline.trim(),
          ...(v.hook ? { hook: v.hook } : {}),
          zielseite: ziel?.zielseite ?? null,
          vorbildId: v.id,
          bildId: null,
          bildUrl: null,
          metaAdId: null,
        };
        const fehler = aendernDialog(`${k} aus Vorbild angelegt`, (d) => {
          for (const kk of d.kampagnen) {
            const s = kk.adsets.find((x) => x.id === adsetId);
            if (s) s.anzeigen.push(anzeige);
          }
          const x = d.vorbilder.find((y) => y.id === v.id);
          if (x) x.status = "in_plan";
        });
        if (fehler) return fehler;
        toast.success(`${k} als Entwurf angelegt`);
      }}
    >
      {adsets.length === 0 ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">Im Plan gibt es noch kein Ad Set. Erst über „Plan bearbeiten“ eine Kampagne mit Ad Set anlegen.</p>
      ) : (
        <Feld label="Ad Set">{(fid) => <Auswahl id={fid} value={adsetId} onChange={setAdsetId} optionen={adsets.map((s) => [s.id, s.label] as const)} />}</Feld>
      )}
      <div className="grid gap-4 sm:grid-cols-[8rem_minmax(0,1fr)]">
        <Feld label="Kennung">{(fid) => <Input id={fid} value={kennung} onChange={(e) => setKennung(e.target.value)} />}</Feld>
        <Feld label="Name">{(fid) => <Input id={fid} value={name} onChange={(e) => setName(e.target.value)} placeholder={doc.namensschema?.anzeige || undefined} />}</Feld>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Feld label="Winkel">{(fid) => <Input id={fid} value={winkel} onChange={(e) => setWinkel(e.target.value)} />}</Feld>
        <Feld label="Headline">{(fid) => <Input id={fid} value={headline} onChange={(e) => setHeadline(e.target.value)} />}</Feld>
      </div>
      <p className="text-xs text-muted-foreground">Bild, Text und Zielseite ergänzt du danach an der Anzeige. Das Bild des Vorbilds wird nicht übernommen.</p>
    </DialogRahmen>
  );
}
