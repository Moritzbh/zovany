"use client";

/**
 * Anzeigen zuordnen: Vorschlag holen (Claude, sonst nach Namen gruppiert), prüfen, ändern, übernehmen.
 * Der Vorschlag speichert nichts. Erst „Übernehmen“ schreibt Katalog und Zuordnung.
 * Ohne Vorschlag lassen sich die nicht zugeordneten Anzeigen einzeln von Hand zuordnen.
 */

import { useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Hinweis } from "@/components/app/baukasten";
import { DetailPanel, FehlerZeile } from "@/components/features/werkzeuge/zustaende";
import { geldFormat, int, pct } from "@/components/features/werkzeuge/format";
import { OHNE_ANGLE, type AngleAnalyse, type AngleTiefe, type ZuordnungUebernahme, type ZuordnungVorschlag } from "@/types/angle-analyse";
import { angleApi } from "./api";
import { AnzeigenListe, Vorschau } from "./anzeigen-liste";
import { AUSWAHL, TEXTLINK } from "./texte";
import { KonnektorZuordnung } from "./konnektor-zuordnung";

const KEIN = "__keine__";

interface AngleEntwurf {
  key: string;
  name: string;
  kernaussage: string;
  avatar: string | null;
  /** Tiefe aus dem Vorschlag, wird unverändert übernommen */
  tiefe?: Partial<AngleTiefe>;
  neu: boolean;
}
interface AnzeigeEntwurf {
  adId: string;
  name: string;
  kampagne: string;
  /** Schlüssel des vorgeschlagenen Angles */
  vorschlag: string;
  wahl: string;
  konfidenz: number | null;
  begruendung: string | null;
}

export function ZuordnungPanel({
  clientId,
  analyse,
  offen,
  onSchliessen,
  onGeaendert,
  onUebernommen,
  onAnlegen,
}: {
  clientId: string;
  analyse: AngleAnalyse;
  offen: boolean;
  onSchliessen: () => void;
  onGeaendert: () => void;
  onUebernommen: () => void;
  onAnlegen: () => void;
}) {
  return (
    <DetailPanel
      offen={offen}
      onSchliessen={onSchliessen}
      titel="Anzeigen zuordnen"
      untertitel="Jede Anzeige bekommt den Angle, mit dem sie verkauft. Erst danach lässt sich der Angle beurteilen."
      breit
    >
      {offen && <Inhalt clientId={clientId} analyse={analyse} onGeaendert={onGeaendert} onUebernommen={onUebernommen} onAnlegen={onAnlegen} />}
    </DetailPanel>
  );
}

function Inhalt({
  clientId,
  analyse,
  onGeaendert,
  onUebernommen,
  onAnlegen,
}: {
  clientId: string;
  analyse: AngleAnalyse;
  onGeaendert: () => void;
  onUebernommen: () => void;
  onAnlegen: () => void;
}) {
  const eur = geldFormat(analyse.waehrung);
  const ohne = analyse.zeilen.find((z) => z.angle === OHNE_ANGLE) ?? null;
  const vorhandene = useMemo(() => analyse.zeilen.filter((z) => z.angle !== OHNE_ANGLE).map((z) => z.angle), [analyse.zeilen]);

  const [quelle, setQuelle] = useState<ZuordnungVorschlag["quelle"] | null>(null);
  const [angles, setAngles] = useState<AngleEntwurf[]>([]);
  const [anzeigen, setAnzeigen] = useState<AnzeigeEntwurf[]>([]);
  const [holt, setHolt] = useState(false);
  const [speichert, setSpeichert] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);

  const bilder = useMemo(() => {
    const m = new Map<string, string | null>();
    for (const z of analyse.zeilen) for (const ad of z.anzeigen) m.set(ad.adId, ad.vorschauBild);
    return m;
  }, [analyse.zeilen]);

  async function hole() {
    setHolt(true);
    setFehler(null);
    try {
      const v = await angleApi.vorschlag(clientId, analyse.zeitraum.tage);
      const entwurf: AngleEntwurf[] = v.angles.map((a, i) => ({ key: `v${i}`, name: a.name, kernaussage: a.kernaussage ?? "", avatar: a.avatar, tiefe: a.tiefe, neu: a.neu }));
      // Angles aus dem Katalog, die der Vorschlag nicht nennt, stehen trotzdem zur Wahl
      const genannt = new Set(entwurf.map((a) => a.name));
      vorhandene.filter((n) => !genannt.has(n)).forEach((n, i) => entwurf.push({ key: `k${i}`, name: n, kernaussage: "", avatar: null, neu: false }));
      const nachName = new Map(entwurf.map((a) => [a.name, a.key]));
      setAngles(entwurf);
      setAnzeigen(
        v.anzeigen.map((ad) => {
          const key = nachName.get(ad.angle) ?? KEIN;
          return { adId: ad.adId, name: ad.name, kampagne: ad.kampagne, vorschlag: key, wahl: key, konfidenz: ad.konfidenz, begruendung: ad.begruendung };
        }),
      );
      setQuelle(v.quelle);
    } catch (e) {
      setFehler(e instanceof Error ? e.message : "Der Vorschlag konnte nicht erstellt werden");
    } finally {
      setHolt(false);
    }
  }

  function verwerfen() {
    setQuelle(null);
    setAngles([]);
    setAnzeigen([]);
    setFehler(null);
  }

  const gewaehlt = anzeigen.filter((ad) => ad.wahl !== KEIN);
  const namen = angles.map((a) => a.name.trim().toLowerCase());
  const leererName = angles.some((a) => a.neu && !a.name.trim());
  const doppelt = namen.some((n, i) => n && namen.indexOf(n) !== i);

  async function uebernehmen() {
    if (!quelle) return;
    setSpeichert(true);
    setFehler(null);
    try {
      const nachKey = new Map(angles.map((a) => [a.key, a]));
      const benutzt = new Set(gewaehlt.map((ad) => ad.wahl));
      const u: ZuordnungUebernahme = {
        // Neue Angles ganz; bestehende nur mit der Tiefe aus dem Vorschlag (füllt im Katalog nur leere Felder)
        angles: angles
          .filter((a) => benutzt.has(a.key) && (a.neu || a.tiefe))
          .map((a) =>
            a.neu
              ? { name: a.name.trim(), kernaussage: a.kernaussage.trim() || null, avatar: a.avatar, ...(a.tiefe ? { tiefe: a.tiefe } : {}) }
              : { name: a.name.trim(), tiefe: a.tiefe },
          ),
        anzeigen: gewaehlt.map((ad) => {
          const unveraendert = ad.wahl === ad.vorschlag;
          return {
            adId: ad.adId,
            angle: (nachKey.get(ad.wahl)?.name ?? "").trim(),
            quelle: unveraendert ? quelle : "manuell",
            konfidenz: unveraendert ? ad.konfidenz : null,
          };
        }),
      };
      const r = await angleApi.uebernehmen(clientId, u);
      toast.success(`${int(r.anzeigen)} Anzeigen zugeordnet, ${int(r.angles)} Angles im Katalog`);
      onUebernommen();
    } catch (e) {
      setFehler(e instanceof Error ? e.message : "Die Zuordnung konnte nicht gespeichert werden");
      setSpeichert(false);
    }
  }

  // ── ohne Vorschlag: Einstieg und Zuordnung von Hand ──
  if (!quelle) {
    return (
      <div className="space-y-8">
        <section aria-label="Vorschlag" className="space-y-3">
          <p className="max-w-[70ch] text-[13px] leading-relaxed text-slate-700">
            {ohne && ohne.anzeigen.length > 0
              ? `${int(ohne.anzeigen.length)} Anzeigen mit ${eur(ohne.werte.ausgaben)} Ausgaben (${pct(analyse.anteilOhneAngle)} des Kontos) haben noch keinen Angle.`
              : "Im Zeitraum ist jede Anzeige mit Ausgaben einem Angle zugeordnet."}{" "}
            Der Vorschlag gruppiert die Anzeigen zu Angles. Gespeichert wird erst, wenn du ihn übernimmst.
          </p>
          {!analyse.claudeBereit && <OhneSchluessel />}
          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm" onClick={hole} disabled={holt}>
              {holt && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />}
              Vorschlag holen
            </Button>
            <button type="button" onClick={onAnlegen} className={cn(TEXTLINK, "text-[13px]")}>
              Angle anlegen
            </button>
          </div>
          {holt && (
            <p className="text-[12px] text-slate-500" aria-live="polite">
              {analyse.claudeBereit ? "Claude liest Texte und Bilder der Anzeigen. Das dauert bis zu einer Minute." : "Gruppiere die Anzeigen nach ihren Namen …"}
            </p>
          )}
          {fehler && <FehlerZeile text={fehler} />}
        </section>

        <KonnektorZuordnung clientId={clientId} tage={analyse.zeitraum.tage} onFertig={onUebernommen} />

        {ohne && ohne.anzeigen.length > 0 && (
          <section aria-label="Von Hand zuordnen" className="border-t border-slate-100 pt-6">
            <h3 className="text-[15px] font-semibold tracking-tight text-slate-900">Von Hand zuordnen</h3>
            <p className="mb-3 mt-0.5 text-[13px] text-slate-500">
              {vorhandene.length > 0 ? "Wähle je Anzeige den Angle. Die Wahl ist sofort gespeichert." : "Dafür braucht es mindestens einen Angle im Katalog."}
            </p>
            <AnzeigenListe clientId={clientId} anzeigen={ohne.anzeigen} angle={OHNE_ANGLE} angles={vorhandene} eur={eur} onGeaendert={onGeaendert} />
          </section>
        )}
      </div>
    );
  }

  // ── Vorschlag prüfen ──
  const editierbar = angles.filter((a) => a.neu);
  return (
    <div className="space-y-8">
      <section aria-label="Herkunft des Vorschlags" className="space-y-2">
        <p className="max-w-[70ch] text-[13px] leading-relaxed text-slate-800">
          <span className="font-semibold text-slate-900">{quelle === "claude" ? "Vorschlag von Claude." : "Vorläufig nach Namen gruppiert."}</span>{" "}
          {quelle === "claude"
            ? "Claude hat Texte und Bilder der Anzeigen gelesen. Prüfe Namen und Zuordnung, bevor du übernimmst."
            : "Die Gruppen folgen nur den Namen der Anzeigen, nicht ihrem Inhalt. Prüfe jede Zuordnung."}
        </p>
        {quelle === "namen" && !analyse.claudeBereit && <OhneSchluessel />}
      </section>

      {editierbar.length > 0 && (
        <section aria-label="Vorgeschlagene Angles" className="border-t border-slate-100 pt-6">
          <h3 className="text-[15px] font-semibold tracking-tight text-slate-900">Neue Angles</h3>
          <p className="mb-3 mt-0.5 text-[13px] text-slate-500">Name und Kernaussage kannst du ändern. In den Katalog kommen nur Angles, denen eine Anzeige zugeordnet ist.</p>
          <div className="@container">
            <ul className="space-y-3">
              {editierbar.map((a, i) => {
                const zahl = anzeigen.filter((ad) => ad.wahl === a.key).length;
                return (
                  <li key={a.key} className="grid grid-cols-1 gap-2 @2xl:grid-cols-[14rem_minmax(0,1fr)_6rem] @2xl:items-center @2xl:gap-x-3">
                    <Input
                      aria-label={`Name von Angle ${i + 1}`}
                      value={a.name}
                      aria-invalid={!a.name.trim()}
                      onChange={(e) => setAngles((l) => l.map((x) => (x.key === a.key ? { ...x, name: e.target.value } : x)))}
                      className="h-9 text-[13px] font-medium"
                      maxLength={80}
                    />
                    <Input
                      aria-label={`Kernaussage von Angle ${i + 1}`}
                      value={a.kernaussage}
                      placeholder="Kernaussage in einem Satz"
                      onChange={(e) => setAngles((l) => l.map((x) => (x.key === a.key ? { ...x, kernaussage: e.target.value } : x)))}
                      className="h-9 text-[13px]"
                    />
                    <span className="text-[12px] tabular-nums text-slate-500 @2xl:text-right">{int(zahl)} Anzeigen</span>
                    {(a.tiefe?.desire || a.tiefe?.emotion) && (
                      <dl className="space-y-0.5 text-[12px] leading-snug text-slate-600 @2xl:col-span-3">
                        {a.tiefe.desire && (
                          <div>
                            <dt className="inline text-slate-500">Verlangen: </dt>
                            <dd className="inline">{a.tiefe.desire}</dd>
                          </div>
                        )}
                        {a.tiefe.emotion && (
                          <div>
                            <dt className="inline text-slate-500">Gefühl: </dt>
                            <dd className="inline">{a.tiefe.emotion}</dd>
                          </div>
                        )}
                      </dl>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
      )}

      <section aria-label="Zuordnung je Anzeige" className="border-t border-slate-100 pt-6">
        <h3 className="text-[15px] font-semibold tracking-tight text-slate-900">Zuordnung je Anzeige</h3>
        <p className="mb-3 mt-0.5 text-[13px] text-slate-500">
          {int(gewaehlt.length)} von {int(anzeigen.length)} Anzeigen werden zugeordnet.
        </p>
        <div className="@container">
          <ul className="divide-y divide-slate-100">
            {anzeigen.map((ad) => (
              <li key={ad.adId} className="grid grid-cols-[2.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 py-2.5 @2xl:grid-cols-[2.5rem_minmax(0,1fr)_14rem]">
                <Vorschau src={bilder.get(ad.adId) ?? null} />
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-slate-900 [overflow-wrap:anywhere]">{ad.name}</p>
                  <p className="text-[12px] leading-snug text-slate-500 [overflow-wrap:anywhere]">
                    {ad.kampagne}
                    {ad.konfidenz !== null && `, Sicherheit ${pct(ad.konfidenz)}`}
                  </p>
                  {ad.begruendung && <p className="mt-0.5 text-[12px] leading-snug text-slate-600">{ad.begruendung}</p>}
                </div>
                <div className="col-start-2 min-w-0 @2xl:col-start-auto">
                  <select
                    aria-label={`Angle für ${ad.name}`}
                    className={AUSWAHL}
                    value={ad.wahl}
                    onChange={(e) => setAnzeigen((l) => l.map((x) => (x.adId === ad.adId ? { ...x, wahl: e.target.value } : x)))}
                  >
                    <option value={KEIN}>Nicht zuordnen</option>
                    {angles.map((a) => (
                      <option key={a.key} value={a.key}>
                        {a.name.trim() || "Ohne Namen"}
                        {a.neu ? " (neu)" : ""}
                      </option>
                    ))}
                  </select>
                  {ad.wahl !== ad.vorschlag && <p className="mt-1 text-[11px] text-slate-500">Von dir geändert</p>}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <div className="sticky bottom-0 -mx-5 -mb-5 flex flex-wrap items-center gap-3 border-t border-slate-200 bg-white px-5 py-3">
        <Button size="sm" onClick={uebernehmen} disabled={speichert || gewaehlt.length === 0 || leererName || doppelt}>
          {speichert && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />}
          Übernehmen
        </Button>
        <Button variant="ghost" size="sm" onClick={verwerfen} disabled={speichert}>
          Vorschlag verwerfen
        </Button>
        <div className="min-w-0 flex-1 basis-48">
          {leererName && <Hinweis ton="fehler">Jeder neue Angle braucht einen Namen.</Hinweis>}
          {!leererName && doppelt && <Hinweis ton="fehler">Zwei Angles tragen denselben Namen.</Hinweis>}
          {fehler && <Hinweis ton="fehler">{fehler}</Hinweis>}
        </div>
      </div>
    </div>
  );
}

function OhneSchluessel() {
  return (
    <Hinweis ton="warnung">
      Ohne Anthropic-Schlüssel gruppiert dieser Vorschlag nur nach den Namen der Anzeigen und ist vorläufig. Echte Angles aus Texten und Bildern
      bekommst du über Claude (unten) oder mit eigenem Schlüssel.{" "}
      <Link href="/settings" className={cn(TEXTLINK, "text-amber-900 hover:text-amber-700")}>
        Schlüssel hinterlegen
      </Link>
    </Hinweis>
  );
}
