"use client";

/**
 * „Was als Nächstes“ im Detail-Panel: der Iterations-Brief je Creative. Oben die Empfehlung und die Diagnose (die
 * Antwort), darunter die Iterationen mit Hook-Varianten, zugeklappt die Belege. „Kopieren“ legt den Brief als Text
 * ab, so wie ein Cutter ihn braucht. Ein neuer Brief nur auf Knopfdruck (kostet einen KI-Aufruf).
 */

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Aufklapper, FehlerZeile, LadeZeile } from "@/components/features/werkzeuge/zustaende";
import { zeitpunkt } from "@/components/features/werkzeuge/format";
import type { IterationsBriefGespeichert } from "@/services/creative-iteration-service";

export interface IterationsZugang {
  lade: (creativeKey: string) => Promise<IterationsBriefGespeichert | null>;
  erstelle: (creativeKey: string) => Promise<IterationsBriefGespeichert>;
}

const EMPFEHLUNG_TEXT: Record<string, string> = { skalieren: "Skalieren", iterieren: "Iterieren", "weiter testen": "Weiter testen", abschalten: "Abschalten" };

function alsText(titel: string, b: IterationsBriefGespeichert["brief"]): string {
  const zeilen = [`Iterations-Brief: ${titel}`, "", `Empfehlung: ${EMPFEHLUNG_TEXT[b.empfehlung] ?? b.empfehlung}. ${b.begruendung}`, `Diagnose: ${b.diagnose}`, ""];
  b.iterationen.forEach((it, i) => {
    zeilen.push(`${i + 1}. ${it.titel}`, `Ändern: ${it.aendern}`, `Warum: ${it.warum}`);
    if (it.hookVarianten.length) zeilen.push("Hook-Varianten:", ...it.hookVarianten.map((h) => `• ${h}`));
    zeilen.push("");
  });
  if (b.belege.length) zeilen.push("Belege:", ...b.belege.map((x) => `• ${x}`));
  return zeilen.join("\n");
}

export function IterationsAbschnitt({ creativeKey, titel, zugang }: { creativeKey: string; titel: string; zugang: IterationsZugang }) {
  // undefined: lädt, null: noch kein Brief, "fehler": Laden fehlgeschlagen (nie als „kein Brief“ zeigen, sonst wird
  // ein vorhandener Brief aus Versehen neu und bezahlt geschrieben)
  const [brief, setBrief] = useState<IterationsBriefGespeichert | null | undefined | "fehler">(undefined);
  const [fuer, setFuer] = useState(creativeKey);
  const [schreibt, setSchreibt] = useState(false);
  const [bestaetigen, setBestaetigen] = useState(false);
  const [versuch, setVersuch] = useState(0);
  // Welches Creative gerade offen ist: ein Brief, der nach einem Wechsel ankommt, landet nicht beim falschen
  const offen = useRef(creativeKey);
  useEffect(() => {
    offen.current = creativeKey;
  }, [creativeKey]);
  if (fuer !== creativeKey) {
    setFuer(creativeKey);
    setBrief(undefined);
    setBestaetigen(false);
    setSchreibt(false);
  }
  useEffect(() => {
    let aktiv = true;
    zugang
      .lade(creativeKey)
      .then((b) => aktiv && setBrief(b))
      .catch(() => aktiv && setBrief("fehler"));
    return () => {
      aktiv = false;
    };
  }, [creativeKey, zugang, versuch]);

  async function schreiben() {
    const fuerKey = creativeKey;
    setBestaetigen(false);
    setSchreibt(true);
    try {
      const neu = await zugang.erstelle(fuerKey);
      if (offen.current === fuerKey) setBrief(neu);
      else toast.success("Brief geschrieben, er steht beim Creative bereit.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Der Brief konnte nicht geschrieben werden.");
    } finally {
      if (offen.current === fuerKey) setSchreibt(false);
    }
  }

  if (brief === undefined) return <LadeZeile text="Lade Brief …" />;
  if (brief === "fehler")
    return (
      <FehlerZeile
        text="Der Brief konnte nicht geladen werden."
        onNeu={() => {
          setBrief(undefined);
          setVersuch((v) => v + 1);
        }}
      />
    );
  if (schreibt) return <LadeZeile text="Schreibe Brief, das dauert bis zu einer Minute …" />;
  if (!brief)
    return (
      <div className="space-y-3">
        <p className="max-w-[68ch] text-[13px] text-slate-600">
          Ein Brief aus den Zahlen dieses Creatives, seiner Videoanalyse und den stärksten Creatives des Kontos: woran es hängt, was bleibt, was sich ändert.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" size="sm" onClick={() => void schreiben()}>
            Brief schreiben
          </Button>
          <span className="text-[12px] text-slate-500">Ein KI-Aufruf, dauert bis zu einer Minute.</span>
        </div>
      </div>
    );

  const b = brief.brief;
  return (
    <div className="space-y-4">
      <div>
        <p className="text-[15px] font-semibold text-slate-900">{EMPFEHLUNG_TEXT[b.empfehlung] ?? b.empfehlung}</p>
        <p className="mt-0.5 max-w-[68ch] text-[13px] text-slate-700">{b.begruendung}</p>
        <p className="mt-2 max-w-[68ch] text-[13px] leading-relaxed text-slate-600">{b.diagnose}</p>
      </div>
      <ol className="space-y-4">
        {b.iterationen.map((it, i) => (
          <li key={i} className="max-w-[68ch]">
            <p className="text-[13px] font-semibold text-slate-900">
              {i + 1}. {it.titel}
            </p>
            <p className="mt-1 text-[13px] leading-relaxed text-slate-800">{it.aendern}</p>
            <p className="mt-1 text-[12px] leading-relaxed text-slate-500">{it.warum}</p>
            {it.hookVarianten.length > 0 && (
              <ul className="mt-2 space-y-1 border-l-0 pl-0">
                {it.hookVarianten.map((h, j) => (
                  <li key={j} className="text-[13px] text-slate-900">
                    „{h}“
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
      {b.belege.length > 0 && (
        <div className="border-b border-slate-100">
          <Aufklapper titel="Belege aus dem Konto" zusatz={`${b.belege.length}`}>
            <ul className="max-w-[68ch] space-y-1.5 text-[13px] text-slate-700">
              {b.belege.map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ul>
          </Aufklapper>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => navigator.clipboard.writeText(alsText(titel, b)).then(() => toast.success("Brief kopiert"), () => toast.error("Kopieren nicht möglich"))}
        >
          Brief kopieren
        </Button>
        {bestaetigen ? (
          <>
            <Button type="button" size="sm" onClick={() => void schreiben()}>
              Ersetzen
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setBestaetigen(false)}>
              Abbrechen
            </Button>
            <span className="text-[12px] text-slate-500" role="status">
              Ersetzt den Brief vom {zeitpunkt(brief.erstelltAm)}. Ein KI-Aufruf.
            </span>
          </>
        ) : (
          <>
            <Button type="button" size="sm" variant="ghost" onClick={() => setBestaetigen(true)}>
              Neu schreiben
            </Button>
            <span className="text-[12px] text-slate-500">
              {zeitpunkt(brief.erstelltAm)}, {brief.modell.startsWith("claude") ? "Claude" : "Gemini"}, Zahlen aus {brief.tage} Tagen
            </span>
          </>
        )}
      </div>
    </div>
  );
}
