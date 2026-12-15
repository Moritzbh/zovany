"use client";

/**
 * KAMPAGNEN-BOARD · Anlegen und Bearbeiten von Kampagne, Ad Set und Anzeige im Plan.
 * Jeder Dialog arbeitet auf einer Kopie und schreibt beim Speichern das ganze Objekt zurück (per ID).
 */

import { useState } from "react";
import { Input } from "@/components/ui/input";
import {
  BUCKETS,
  PLAN_STATUS,
  type Betrag,
  type PlanAdSet,
  type PlanAnzeige,
  type PlanKampagne,
  type Zielseite,
} from "@/types/kampagnen-board";
import { Auswahl, BetragEingabe, BildFeld, Feld, Textfeld } from "./bausteine";
import { DialogRahmen } from "./dialog-rahmen";
import { BUCKET_LABEL, STATUS_LABEL } from "./format";
import { useBoard } from "./kontext";
import { findeAdSet, findeAnzeige, findeKampagne, kennungVorschlagen, neueId } from "./plan-ansicht";

const STATUS_OPTIONEN = PLAN_STATUS.map((s) => [s, STATUS_LABEL[s]] as const);
const CTAS = ["Shop Now", "Learn More", "See Details", "Order Now", "Buy Now", "Get Offer", "Sign Up", "Jetzt einkaufen", "Mehr dazu"];

function leer(s: string | undefined | null): string | undefined {
  const t = (s ?? "").trim();
  return t ? t : undefined;
}

function nullWennLeer(s: string | undefined | null): string | null {
  const t = (s ?? "").trim();
  return t ? t : null;
}

function ZielseiteFelder({ wert, onChange }: { wert: Zielseite | null; onChange: (z: Zielseite | null) => void }) {
  const label = wert?.label ?? "";
  const url = wert?.url ?? "";
  const setzen = (l: string, u: string) => onChange(l.trim() || u.trim() ? { label: l, url: u } : null);
  return (
    <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <Feld label="Zielseite, Name">{(id) => <Input id={id} value={label} onChange={(e) => setzen(e.target.value, url)} placeholder="lp-presell" />}</Feld>
      <Feld label="Zielseite, Link">{(id) => <Input id={id} type="url" inputMode="url" value={url} onChange={(e) => setzen(label, e.target.value)} placeholder="https://" />}</Feld>
    </div>
  );
}

function zielseitePruefen(z: Zielseite | null): string | void {
  if (!z) return;
  if (!z.url.trim()) return "Zielseite: bitte den Link eintragen oder beide Felder leeren.";
  if (!/^https?:\/\//i.test(z.url.trim())) return "Zielseite: der Link muss mit https:// beginnen.";
}

function zielseiteSauber(z: Zielseite | null): Zielseite | null {
  if (!z) return null;
  const url = z.url.trim();
  return { label: z.label.trim() || url, url };
}

function betragPruefen(name: string, b: Betrag | null | undefined): string | void {
  if (b && b.wert === null) return `${name}: bitte eine Zahl eintragen oder das Feld leeren.`;
}

// ─────────────── Kampagne ───────────────

export function KampagneDialog({ kampagneId, onSchliessen }: { kampagneId: string | null; onSchliessen: () => void }) {
  const { doc, aendernDialog, waehrung } = useBoard();
  const vorhanden = findeKampagne(doc, kampagneId);
  const [k, setK] = useState<PlanKampagne>(
    () => (vorhanden ? structuredClone(vorhanden) : { id: neueId(), name: "", bucket: "testing", status: "entwurf", budget: "", budgetTag: null, zweck: "", metaCampaignId: null, adsets: [] })
  );
  const set = <K extends keyof PlanKampagne>(key: K, v: PlanKampagne[K]) => setK((x) => ({ ...x, [key]: v }));
  // Strecken, die im Plan schon vorkommen, als Vorschlag, damit dieselbe Strecke immer gleich heißt
  const strecken = [...new Set(doc.kampagnen.map((x) => x.strecke?.trim()).filter((s): s is string => !!s))];

  return (
    <DialogRahmen
      offen
      onSchliessen={onSchliessen}
      titel={vorhanden ? "Kampagne bearbeiten" : "Neue Kampagne"}
      beschreibung="Steht im Plan, bis eine Meta-Kampagne mit diesem Namen oder dieser ID auftaucht."
      onSpeichern={() => {
        if (!k.name.trim()) return "Die Kampagne braucht einen Namen.";
        const b = betragPruefen("Tagesbudget", k.budgetTag);
        if (b) return b;
        const fertig: PlanKampagne = { ...k, name: k.name.trim(), strecke: k.strecke?.trim() || "", budget: k.budget.trim(), zweck: k.zweck.trim(), metaCampaignId: nullWennLeer(k.metaCampaignId) };
        return aendernDialog(vorhanden ? `Kampagne ${fertig.name} geändert` : `Kampagne ${fertig.name} angelegt`, (d) => {
          const i = d.kampagnen.findIndex((x) => x.id === fertig.id);
          if (i >= 0) d.kampagnen[i] = { ...fertig, adsets: d.kampagnen[i].adsets };
          else d.kampagnen.push(fertig);
        });
      }}
    >
      <Feld label="Name">{(id) => <Input id={id} value={k.name} onChange={(e) => set("name", e.target.value)} placeholder="KW · T1 · BoF-Test · ABO" autoFocus />}</Feld>
      <Feld label="Strecke" hinweis="Marke oder Geschäftsstrecke, nach der die Liste gruppiert wird. Leer lassen heißt ohne Strecke.">
        {(id) => (
          <>
            <Input id={id} list={`${id}-strecken`} value={k.strecke ?? ""} onChange={(e) => set("strecke", e.target.value)} placeholder="Vorsorge" />
            <datalist id={`${id}-strecken`}>
              {strecken.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </>
        )}
      </Feld>
      <div className="grid gap-4 sm:grid-cols-3">
        <Feld label="Bucket">{(id) => <Auswahl id={id} value={k.bucket} onChange={(v) => set("bucket", v)} optionen={BUCKETS.map((b) => [b, BUCKET_LABEL[b]] as const)} />}</Feld>
        <Feld label="Status">{(id) => <Auswahl id={id} value={k.status} onChange={(v) => set("status", v)} optionen={STATUS_OPTIONEN} />}</Feld>
        <Feld label="Budget in Worten">{(id) => <Input id={id} value={k.budget} onChange={(e) => set("budget", e.target.value)} placeholder="100 € am Tag" />}</Feld>
      </div>
      <BetragEingabe label="Tagesbudget als Zahl (für den Abgleich mit dem Konto)" wert={k.budgetTag ?? null} onChange={(b) => set("budgetTag", b)} standardWaehrung={waehrung || "EUR"} />
      <Feld label="Zweck">{(id) => <Textfeld id={id} value={k.zweck} onChange={(e) => set("zweck", e.target.value)} rows={2} placeholder="Was diese Kampagne klären oder liefern soll" />}</Feld>
      <Feld label="Meta-Kampagnen-ID (von Hand verknüpfen)" hinweis="Nur nötig, wenn der Abgleich über den Namen nicht greift.">
        {(id) => <Input id={id} value={k.metaCampaignId ?? ""} onChange={(e) => set("metaCampaignId", e.target.value)} inputMode="numeric" placeholder="1202…" />}
      </Feld>
    </DialogRahmen>
  );
}

// ─────────────── Ad Set ───────────────

export function AdSetDialog({ kampagneId, adsetId, onSchliessen }: { kampagneId: string; adsetId: string | null; onSchliessen: () => void }) {
  const { doc, aendernDialog, waehrung } = useBoard();
  const vorhanden = findeAdSet(doc, adsetId)?.adset ?? null;
  const kampagne = findeKampagne(doc, kampagneId);
  const [s, setS] = useState<PlanAdSet>(
    () => (vorhanden ? structuredClone(vorhanden) : { id: neueId(), name: "", status: "entwurf", budget: "", budgetTag: null, stufe: "", zielseite: null, leerText: "", metaAdsetId: null, anzeigen: [] })
  );
  const set = <K extends keyof PlanAdSet>(key: K, v: PlanAdSet[K]) => setS((x) => ({ ...x, [key]: v }));
  const schema = doc.namensschema?.adset;

  return (
    <DialogRahmen
      offen
      onSchliessen={onSchliessen}
      titel={vorhanden ? "Ad Set bearbeiten" : "Neues Ad Set"}
      beschreibung={kampagne ? `In ${kampagne.name}` : undefined}
      onSpeichern={() => {
        if (!s.name.trim()) return "Das Ad Set braucht einen Namen.";
        const b = betragPruefen("Tagesbudget", s.budgetTag) || zielseitePruefen(s.zielseite);
        if (b) return b;
        const fertig: PlanAdSet = { ...s, name: s.name.trim(), budget: s.budget.trim(), stufe: s.stufe.trim(), zielseite: zielseiteSauber(s.zielseite), leerText: leer(s.leerText), metaAdsetId: nullWennLeer(s.metaAdsetId) };
        return aendernDialog(vorhanden ? `Ad Set ${fertig.name} geändert` : `Ad Set ${fertig.name} angelegt`, (d) => {
          const alt = findeAdSet(d, fertig.id);
          if (alt) {
            const i = alt.kampagne.adsets.findIndex((x) => x.id === fertig.id);
            alt.kampagne.adsets[i] = { ...fertig, anzeigen: alt.adset.anzeigen };
          } else {
            findeKampagne(d, kampagneId)?.adsets.push(fertig);
          }
        });
      }}
    >
      <Feld label="Name" hinweis={schema ? `Namensschema: ${schema}` : undefined}>
        {(id) => <Input id={id} value={s.name} onChange={(e) => set("name", e.target.value)} placeholder={schema || "T1-A · Presell"} autoFocus />}
      </Feld>
      <div className="grid gap-4 sm:grid-cols-3">
        <Feld label="Status">{(id) => <Auswahl id={id} value={s.status} onChange={(v) => set("status", v)} optionen={STATUS_OPTIONEN} />}</Feld>
        <Feld label="Budget in Worten">{(id) => <Input id={id} value={s.budget} onChange={(e) => set("budget", e.target.value)} placeholder="35 € am Tag" />}</Feld>
        <Feld label="Stufe">{(id) => <Input id={id} value={s.stufe} onChange={(e) => set("stufe", e.target.value)} placeholder="solution aware, Vorschaltseite" />}</Feld>
      </div>
      <BetragEingabe label="Tagesbudget als Zahl" wert={s.budgetTag ?? null} onChange={(b) => set("budgetTag", b)} standardWaehrung={waehrung || "EUR"} />
      <ZielseiteFelder wert={s.zielseite} onChange={(z) => set("zielseite", z)} />
      <Feld label="Text, solange das Ad Set leer ist">{(id) => <Input id={id} value={s.leerText ?? ""} onChange={(e) => set("leerText", e.target.value)} placeholder="Füllt sich ab 2 bis 3 validierten Winnern." />}</Feld>
      <Feld label="Meta-Ad-Set-ID (von Hand verknüpfen)" hinweis="Nur nötig, wenn der Abgleich über den Namen nicht greift.">
        {(id) => <Input id={id} value={s.metaAdsetId ?? ""} onChange={(e) => set("metaAdsetId", e.target.value)} inputMode="numeric" />}
      </Feld>
    </DialogRahmen>
  );
}

// ─────────────── Anzeige ───────────────

export function AnzeigeDialog({ adsetId, anzeigeId, vorlage, onSchliessen }: { adsetId: string; anzeigeId: string | null; vorlage?: Partial<PlanAnzeige>; onSchliessen: () => void }) {
  const { doc, aendernDialog, board, ansicht } = useBoard();
  const vorhanden = findeAnzeige(doc, anzeigeId)?.anzeige ?? null;
  const ort = findeAdSet(doc, adsetId);
  const [a, setA] = useState<PlanAnzeige>(() =>
    vorhanden
      ? structuredClone(vorhanden)
      : { id: neueId(), kennung: kennungVorschlagen(doc, ansicht.client.name), name: "", status: "entwurf", winkel: "", headline: "", zielseite: ort?.adset.zielseite ?? null, bildId: null, bildUrl: null, vorbildId: null, metaAdId: null, ...vorlage }
  );
  const set = <K extends keyof PlanAnzeige>(key: K, v: PlanAnzeige[K]) => setA((x) => ({ ...x, [key]: v }));
  const schema = doc.namensschema?.anzeige;
  const vorbildOptionen = [["", "kein Vorbild"] as const, ...doc.vorbilder.map((v) => [v.id, [v.seite || "Vorbild", v.hook || v.angle || v.headline].filter(Boolean).join(": ").slice(0, 90)] as const)];

  return (
    <DialogRahmen
      offen
      onSchliessen={onSchliessen}
      titel={vorhanden ? `Anzeige ${vorhanden.kennung} bearbeiten` : "Neue Anzeige"}
      beschreibung={ort ? `In ${ort.kampagne.name}, Ad Set ${ort.adset.name}` : undefined}
      onSpeichern={() => {
        const kennung = a.kennung.trim();
        if (!kennung) return "Die Anzeige braucht eine Kennung, sie ist auch der utm_content.";
        if (/\s/.test(kennung)) return "Die Kennung darf keine Leerzeichen enthalten, z. B. HE-12.";
        if (!a.name.trim()) return "Die Anzeige braucht einen Namen.";
        const doppelt = doc.kampagnen.flatMap((k) => k.adsets.flatMap((s) => s.anzeigen)).find((x) => x.id !== a.id && x.kennung.trim().toLowerCase() === kennung.toLowerCase());
        if (doppelt) return `Die Kennung ${kennung} hat schon die Anzeige „${doppelt.name}“.`;
        const z = zielseitePruefen(a.zielseite ?? null);
        if (z) return z;
        const fertig: PlanAnzeige = {
          ...a,
          kennung,
          name: a.name.trim(),
          winkel: a.winkel.trim(),
          headline: a.headline.trim(),
          hook: leer(a.hook),
          primaryText: leer(a.primaryText),
          beschreibung: leer(a.beschreibung),
          cta: leer(a.cta),
          utmContent: leer(a.utmContent),
          notiz: leer(a.notiz),
          zielseite: zielseiteSauber(a.zielseite ?? null),
          vorbildId: a.vorbildId || null,
          metaAdId: nullWennLeer(a.metaAdId),
        };
        return aendernDialog(vorhanden ? `Anzeige ${kennung} geändert` : `Anzeige ${kennung} angelegt`, (d) => {
          const alt = findeAnzeige(d, fertig.id);
          if (alt) {
            const i = alt.adset.anzeigen.findIndex((x) => x.id === fertig.id);
            alt.adset.anzeigen[i] = fertig;
          } else {
            findeAdSet(d, adsetId)?.adset.anzeigen.push(fertig);
          }
          if (fertig.vorbildId) {
            const v = d.vorbilder.find((x) => x.id === fertig.vorbildId);
            if (v && v.status === "gemerkt") v.status = "in_plan";
          }
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-[8rem_minmax(0,1fr)_9rem]">
        <Feld label="Kennung">{(id) => <Input id={id} value={a.kennung} onChange={(e) => set("kennung", e.target.value)} placeholder="HE-12" autoFocus={!vorhanden} />}</Feld>
        <Feld label="Name" hinweis={schema ? `Namensschema: ${schema}` : undefined}>{(id) => <Input id={id} value={a.name} onChange={(e) => set("name", e.target.value)} placeholder={schema || "HE-12 · Dinner-TV74 · lp-presell"} />}</Feld>
        <Feld label="Status">{(id) => <Auswahl id={id} value={a.status} onChange={(v) => set("status", v)} optionen={STATUS_OPTIONEN} />}</Feld>
      </div>
      <BildFeld
        label="Bild"
        url={a.bildUrl ?? null}
        hochladen={board.bildHochladen}
        onHochgeladen={({ bildId, url }) => setA((x) => ({ ...x, bildId, bildUrl: url }))}
        onEntfernen={() => setA((x) => ({ ...x, bildId: null, bildUrl: null }))}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Feld label="Winkel">{(id) => <Input id={id} value={a.winkel} onChange={(e) => set("winkel", e.target.value)} placeholder="Preisrechnung gegen den Akustiker" />}</Feld>
        <Feld label="Hook">{(id) => <Input id={id} value={a.hook ?? ""} onChange={(e) => set("hook", e.target.value)} placeholder="The TV is at 74 again." />}</Feld>
        <Feld label="Headline">{(id) => <Input id={id} value={a.headline} onChange={(e) => set("headline", e.target.value)} />}</Feld>
        <Feld label="CTA">
          {(id) => (
            <>
              <Input id={id} list={`${id}-liste`} value={a.cta ?? ""} onChange={(e) => set("cta", e.target.value)} placeholder="Learn More" />
              <datalist id={`${id}-liste`}>
                {CTAS.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </>
          )}
        </Feld>
      </div>
      <Feld label="Primary Text">{(id) => <Textfeld id={id} value={a.primaryText ?? ""} onChange={(e) => set("primaryText", e.target.value)} rows={6} className="max-h-72" />}</Feld>
      <Feld label="Beschreibung">{(id) => <Input id={id} value={a.beschreibung ?? ""} onChange={(e) => set("beschreibung", e.target.value)} />}</Feld>
      <ZielseiteFelder wert={a.zielseite ?? null} onChange={(z) => set("zielseite", z)} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Feld label="utm_content" hinweis="Leer lassen: die Kennung gilt.">{(id) => <Input id={id} value={a.utmContent ?? ""} onChange={(e) => set("utmContent", e.target.value)} placeholder={a.kennung || "Kennung"} />}</Feld>
        <Feld label="Vorbild">{(id) => <Auswahl id={id} value={a.vorbildId ?? ""} onChange={(v) => set("vorbildId", v || null)} optionen={vorbildOptionen} />}</Feld>
      </div>
      <Feld label="Notiz">{(id) => <Textfeld id={id} value={a.notiz ?? ""} onChange={(e) => set("notiz", e.target.value)} rows={2} />}</Feld>
      <Feld label="Meta-Anzeigen-ID (von Hand verknüpfen)" hinweis="Nur nötig, wenn weder UTM noch Name die Anzeige im Konto finden.">
        {(id) => <Input id={id} value={a.metaAdId ?? ""} onChange={(e) => set("metaAdId", e.target.value)} inputMode="numeric" />}
      </Feld>
    </DialogRahmen>
  );
}
