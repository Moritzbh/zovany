"use client";

/**
 * Seitenpanel für einen Angle: Argument, Begründung des Urteils, Zahlen gegen die Vorperiode, die Anzeigen dahinter
 * (mit Umhängen auf einen anderen Angle), Katalogeintrag bearbeiten und löschen.
 */

import { useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { tabelle } from "@/components/app/baukasten";
import { Aufklapper, DetailPanel, FehlerZeile, LadeZeile } from "@/components/features/werkzeuge/zustaende";
import { TON_TEXT, geldFormat, int, pct, tag, type Geld } from "@/components/features/werkzeuge/format";
import { OHNE_ANGLE, type AngleAnalyse, type AngleWerte, type AngleZeile, type KatalogEingabe, type KatalogEintrag } from "@/types/angle-analyse";
import { angleApi } from "./api";
import { AnzeigenListe } from "./anzeigen-liste";
import { UrteilText } from "./analyse-view";
import { KatalogFormular } from "./katalog-formular";
import { SIGNAL_TEXT, STUFE_TEXT, cpaTrend, prozent, signaleGeordnet } from "./texte";

export function AnglePanel({
  clientId,
  analyse,
  angle,
  onSchliessen,
  onGeaendert,
  onGespeichert,
}: {
  clientId: string;
  analyse: AngleAnalyse;
  /** Name des Angles, null = geschlossen */
  angle: string | null;
  onSchliessen: () => void;
  /** eine Anzeige wurde umgehängt: nach dem Schließen neu rechnen */
  onGeaendert: () => void;
  /** Katalog geändert: sofort neu laden. `neuerName` gesetzt, wenn das Panel offen bleiben soll */
  onGespeichert: (neuerName: string | null) => void;
}) {
  const z = angle ? analyse.zeilen.find((x) => x.angle === angle) ?? null : null;
  const eur = geldFormat(analyse.waehrung);
  const angles = analyse.zeilen.filter((x) => x.angle !== OHNE_ANGLE).map((x) => x.angle);

  return (
    <DetailPanel
      offen={!!z}
      onSchliessen={onSchliessen}
      titel={z?.angle ?? "Angle"}
      untertitel={
        z ? (
          <>
            <UrteilText z={z} klein />
            {z.stufe && <span className="text-slate-500">, {STUFE_TEXT[z.stufe]}</span>}
          </>
        ) : undefined
      }
      breit
    >
      {z && <Inhalt key={z.katalogId ?? z.angle} clientId={clientId} analyse={analyse} z={z} eur={eur} angles={angles} onGeaendert={onGeaendert} onGespeichert={onGespeichert} />}
    </DetailPanel>
  );
}

function Inhalt({
  clientId,
  analyse,
  z,
  eur,
  angles,
  onGeaendert,
  onGespeichert,
}: {
  clientId: string;
  analyse: AngleAnalyse;
  z: AngleZeile;
  eur: Geld;
  angles: string[];
  onGeaendert: () => void;
  onGespeichert: (neuerName: string | null) => void;
}) {
  return (
    <div className="space-y-8">
      <Tiefe z={z} />
      <section aria-label="Argument" className="space-y-3">
        <p className="max-w-[70ch] text-[15px] leading-relaxed text-slate-900">
          {z.kernaussage ?? <span className="text-slate-500">Noch keine Kernaussage hinterlegt.</span>}
        </p>
        <p className="text-[13px] text-slate-800">
          <span className="text-slate-500">Produkt </span>
          {z.produkt ?? "nicht hinterlegt"}
        </p>
        <p className="max-w-[70ch] text-[13px] leading-relaxed text-slate-700">{z.begruendung}</p>
        {z.signale.length > 0 && (
          <ul className="max-w-[70ch] space-y-1.5">
            {signaleGeordnet(z.signale).map((s) =>
              s === "warenkorb_bricht_ab" ? (
                <li key={s} className="border-l-2 border-amber-500 pl-3 text-[13px] leading-relaxed text-amber-900">
                  <span className="font-semibold">{SIGNAL_TEXT[s].kurz}.</span> {z.signalBelege[s] ?? SIGNAL_TEXT[s].lang} Das trifft jede Anzeige dahinter, prüf
                  Warenkorb und Checkout zuerst.
                </li>
              ) : (
                <li key={s} className="text-[13px] leading-relaxed text-slate-600">
                  <span className="font-medium text-slate-900">{SIGNAL_TEXT[s].kurz}.</span> {z.signalBelege[s] ?? SIGNAL_TEXT[s].lang}
                </li>
              ),
            )}
          </ul>
        )}
      </section>

      {z.urteil !== "ungetestet" && <Vergleich z={z} analyse={analyse} eur={eur} />}

      <section aria-label="Anzeigen" className="border-t border-slate-100 pt-6">
        <h3 className="text-[15px] font-semibold tracking-tight text-slate-900">Anzeigen</h3>
        <p className="mb-3 mt-0.5 text-[13px] text-slate-500">
          {z.anzeigen.length > 0
            ? "Gehört eine Anzeige zu einem anderen Argument, häng sie über das Auswahlfeld um."
            : "Diesem Angle ist noch keine Anzeige mit Ausgaben zugeordnet."}
        </p>
        {z.anzeigen.length > 0 && <AnzeigenListe clientId={clientId} anzeigen={z.anzeigen} angle={z.angle} angles={angles} eur={eur} onGeaendert={onGeaendert} />}
      </section>

      <Katalog clientId={clientId} z={z} onGespeichert={onGespeichert} />
    </div>
  );
}

// ── Tiefe: was unter dem Angle liegt ────────────────────────────────────────────────────────────────────────

function Tiefe({ z }: { z: AngleZeile }) {
  if (z.angle === OHNE_ANGLE) return null;
  const reihen = [
    { name: "Avatar", wert: z.avatar },
    { name: "Verlangen", wert: z.tiefe.desire },
    { name: "Schmerz", wert: z.tiefe.schmerz },
    { name: "Gefühl", wert: z.tiefe.emotion },
    { name: "Auslöser", wert: z.tiefe.moment },
    { name: "Beleg", wert: z.tiefe.beleg },
  ].filter((r): r is { name: string; wert: string } => !!r.wert?.trim());

  return (
    <section aria-label="Tiefe">
      {reihen.length === 0 ? (
        <p className="max-w-[70ch] text-[13px] leading-relaxed text-slate-500">
          Noch keine Tiefe hinterlegt. Über Claude zuordnen füllt Verlangen, Schmerz und Gefühl aus Anzeige und Zielseite.
        </p>
      ) : (
        <dl className="max-w-[70ch] space-y-2.5 text-[13px] leading-relaxed">
          {reihen.map((r) => (
            <div key={r.name} className="sm:grid sm:grid-cols-[6.5rem_minmax(0,1fr)] sm:gap-x-6">
              <dt className="text-[12px] text-slate-500 sm:text-[13px]">{r.name}</dt>
              <dd className={r.name === "Verlangen" ? "font-medium text-slate-900" : "text-slate-800"}>{r.wert}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

// ── Zahlen gegen die Vorperiode ─────────────────────────────────────────────────────────────────────────────

function Vergleich({ z, analyse, eur }: { z: AngleZeile; analyse: AngleAnalyse; eur: Geld }) {
  const v = z.vorperiode;
  const trend = cpaTrend(z.werte.cpa, v?.cpa);
  const db2 = (w: AngleWerte) => (w.db2 === null ? "k. A." : eur(w.db2));
  // Klickzahlen nur gegen Angles derselben Funnel-Stufe, nie gegen das ganze Konto
  const stufe = z.stufe && z.stufe !== "gemischt" ? z.stufe : null;
  const mittel = stufe ? analyse.vergleich.jeStufe[stufe] : undefined;
  const gegen = (wert: number | null | undefined, stellen = 1) =>
    stufe && wert !== null && wert !== undefined ? `Mittel ${STUFE_TEXT[stufe]} ${prozent(wert, stellen)}` : undefined;
  const kaufJeWarenkorb = (w: AngleWerte) => (w.kaufJeWarenkorb === null && w.kaeufe > w.warenkorb ? "nicht lesbar" : prozent(w.kaufJeWarenkorb, 0));
  const zeilen: { name: string; jetzt: string; vorher: string; ton?: "gut" | "schlecht" | "neutral" | "warnung"; neben?: string }[] = [
    { name: "Ausgaben", jetzt: eur(z.werte.ausgaben), vorher: v ? eur(v.ausgaben) : "·", neben: `${pct(z.anteilAusgaben)} des Kontos` },
    { name: "Käufe", jetzt: int(z.werte.kaeufe), vorher: v ? int(v.kaeufe) : "·" },
    { name: "CPA", jetzt: eur(z.werte.cpa), vorher: v ? eur(v.cpa) : "·", ton: trend },
    { name: "Umsatz", jetzt: eur(z.werte.umsatz), vorher: v ? eur(v.umsatz) : "·" },
    {
      name: "DB2",
      jetzt: db2(z.werte),
      vorher: v ? db2(v) : "·",
      neben: z.werte.db2 !== null && z.werte.db2Tage < analyse.zeitraum.tage ? `aus ${int(z.werte.db2Tage)} von ${int(analyse.zeitraum.tage)} Tagen` : undefined,
    },
    { name: "CTR", jetzt: prozent(z.werte.ctr), vorher: v ? prozent(v.ctr) : "·", neben: gegen(mittel?.ctr) },
    { name: "Warenkorb je Klick", jetzt: prozent(z.werte.warenkorbJeKlick), vorher: v ? prozent(v.warenkorbJeKlick) : "·", neben: gegen(mittel?.warenkorbJeKlick) },
    { name: "Kauf je Klick", jetzt: prozent(z.werte.kaufrateJeKlick, 2), vorher: v ? prozent(v.kaufrateJeKlick, 2) : "·", neben: gegen(mittel?.kaufrateJeKlick, 2) },
    {
      name: "Kauf je Warenkorb",
      jetzt: kaufJeWarenkorb(z.werte),
      vorher: v ? kaufJeWarenkorb(v) : "·",
      ton: z.signale.includes("warenkorb_bricht_ab") ? "warnung" : undefined,
      neben:
        analyse.konto.kaufJeWarenkorb !== null
          ? `Konto ${prozent(analyse.konto.kaufJeWarenkorb, 0)}, ${int(z.werte.warenkorb)} Warenkörbe`
          : `${int(z.werte.warenkorb)} Warenkörbe`,
    },
  ];

  return (
    <section aria-label="Zahlen" className="border-t border-slate-100 pt-6">
      <h3 className="text-[15px] font-semibold tracking-tight text-slate-900">Zahlen</h3>
      <p className="mb-3 mt-0.5 text-[13px] text-slate-500">
        {tag(analyse.zeitraum.von)} bis {tag(analyse.zeitraum.bis)} gegen {tag(analyse.zeitraum.vorVon)} bis {tag(analyse.zeitraum.vorBis)}.
        {!v && " In der Vorperiode hatte der Angle keine Ausgaben."}
      </p>
      <table className={cn(tabelle.tabelle, "max-w-xl")}>
        <thead>
          <tr className={tabelle.kopf}>
            <th scope="col" className={tabelle.th}>Kennzahl</th>
            <th scope="col" className={tabelle.thZahl}>Zeitraum</th>
            <th scope="col" className={cn(tabelle.thZahl, "pr-0")}>Vorperiode</th>
          </tr>
        </thead>
        <tbody>
          {zeilen.map((r) => (
            <tr key={r.name} className={tabelle.zeile}>
              <th scope="row" className={cn(tabelle.td, "text-left font-normal")}>
                {r.name}
                {r.neben && <span className={tabelle.neben}>{r.neben}</span>}
              </th>
              <td className={cn(tabelle.tdZahl, "whitespace-nowrap", r.ton && r.ton !== "neutral" && cn("font-medium", r.ton === "warnung" ? "text-amber-900" : TON_TEXT[r.ton]))}>{r.jetzt}</td>
              <td className={cn(tabelle.tdZahl, "whitespace-nowrap pr-0 text-slate-600")}>{r.vorher}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

// ── Katalogeintrag bearbeiten und löschen ───────────────────────────────────────────────────────────────────

function Katalog({ clientId, z, onGespeichert }: { clientId: string; z: AngleZeile; onGespeichert: (neuerName: string | null) => void }) {
  const [offen, setOffen] = useState(false);
  const [eintrag, setEintrag] = useState<KatalogEintrag | null>(null);
  const [laedt, setLaedt] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const [frage, setFrage] = useState(false);
  const [loescht, setLoescht] = useState(false);

  async function lade() {
    if (!z.katalogId) return;
    setLaedt(true);
    setFehler(null);
    try {
      const d = await angleApi.katalog(clientId);
      const e = d.katalog.find((k) => k.id === z.katalogId) ?? null;
      if (!e) setFehler("Der Eintrag steht nicht mehr im Katalog");
      setEintrag(e);
    } catch (e) {
      setFehler(e instanceof Error ? e.message : "Der Katalog konnte nicht geladen werden");
    } finally {
      setLaedt(false);
    }
  }

  async function speichere(e: KatalogEingabe) {
    if (z.katalogId) await angleApi.aendern(clientId, z.katalogId, e);
    else await angleApi.anlegen(clientId, e);
    toast.success("Angle gespeichert");
    onGespeichert(e.name);
  }

  async function loesche() {
    if (!z.katalogId) return;
    setLoescht(true);
    try {
      await angleApi.loeschen(clientId, z.katalogId);
      toast.success(`Angle „${z.angle}“ gelöscht`);
      onGespeichert(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Der Angle konnte nicht gelöscht werden");
      setLoescht(false);
    }
  }

  const anfang: KatalogEingabe = eintrag
    ? { name: eintrag.name, kernaussage: eintrag.kernaussage, avatar: eintrag.avatar, produkt: eintrag.produkt, tiefe: eintrag.tiefe, statusHand: eintrag.statusHand, notiz: eintrag.notiz }
    : { name: z.angle, kernaussage: z.kernaussage, avatar: z.avatar, produkt: z.produkt, tiefe: z.tiefe, statusHand: z.statusHand };

  return (
    <div>
      <Aufklapper
        titel={z.katalogId ? "Katalogeintrag bearbeiten" : "In den Katalog aufnehmen"}
        offen={offen}
        onOffen={(o) => {
          setOffen(o);
          if (o && !eintrag && !laedt) void lade();
        }}
      >
        {laedt && <LadeZeile text="Lade den Eintrag …" />}
        {fehler && <FehlerZeile text={fehler} onNeu={lade} />}
        {!laedt && !fehler && (z.katalogId ? eintrag : true) && (
          <KatalogFormular key={eintrag?.id ?? "neu"} anfang={anfang} mitStatus aktionText="Speichern" onSpeichern={speichere} />
        )}
      </Aufklapper>

      {z.katalogId && (
        <div className="border-t border-slate-100 pt-4">
          {!frage ? (
            <Button variant="destructive" size="sm" onClick={() => setFrage(true)}>
              Angle löschen
            </Button>
          ) : (
            <div role="alertdialog" aria-label="Angle löschen" className="space-y-3">
              <p className="max-w-[62ch] text-[13px] leading-relaxed text-slate-800">
                „{z.angle}“ wirklich löschen?{" "}
                {z.anzeigen.length > 0
                  ? `Die ${int(z.anzeigen.length)} Anzeigen bleiben in Meta unverändert und stehen danach unter „${OHNE_ANGLE}“.`
                  : "Dem Angle ist keine Anzeige zugeordnet."}{" "}
                Das lässt sich nicht rückgängig machen.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button variant="destructive" size="sm" onClick={loesche} disabled={loescht}>
                  {loescht && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />}
                  Endgültig löschen
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setFrage(false)} disabled={loescht} autoFocus>
                  Abbrechen
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
