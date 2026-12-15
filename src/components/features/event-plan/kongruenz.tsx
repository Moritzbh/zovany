"use client";

/**
 * KONGRUENZ · sagt die Zielseite dasselbe wie die Anzeige? Sale-Grund, Angebot, Frist, Knappheit, Garantie.
 * Die Begriffe je Feld sind Vorschläge und frei änderbar, die Prüfung liest die Seiten live. Das Ergebnis wird
 * mit dem Plan gespeichert, damit man später sieht, was am Prüftag auf der Seite stand.
 */

import { useState } from "react";
import { Check, Loader2, Minus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Hinweis } from "@/components/app/baukasten";
import { zeitpunkt } from "@/components/features/werkzeuge/format";
import type { KongruenzBegriffe, KongruenzFeld, KongruenzSeite } from "@/types/event-kalender";
import { KONGRUENZ_FELDER, KONGRUENZ_LABEL } from "@/types/event-kalender";
import { Dazu, Teil, Weg, feld } from "./bausteine";

export interface KongruenzProps {
  clientId: string;
  /** Zielseiten aus den Kampagnen des Anlasses im Board */
  ausKampagnen: string[];
  begriffe: KongruenzBegriffe;
  seiten: KongruenzSeite[];
  onBegriffe: (b: KongruenzBegriffe) => void;
  onSeiten: (s: KongruenzSeite[]) => void;
}

const liste = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 20);

export function Kongruenz({ clientId, ausKampagnen, begriffe, seiten, onBegriffe, onSeiten }: KongruenzProps) {
  const [eigene, setEigene] = useState<string[]>(() => seiten.map((s) => s.url).filter((u) => !ausKampagnen.includes(u)));
  const [prueft, setPrueft] = useState(false);
  const [offen, setOffen] = useState<string | null>(null);
  const urls = [...new Set([...ausKampagnen, ...eigene.map((u) => u.trim()).filter(Boolean)])];

  async function pruefen() {
    const gueltig = urls.filter((u) => /^https:\/\//i.test(u));
    if (!gueltig.length) return toast.error("Mindestens eine https-Adresse angeben");
    setPrueft(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/event-kalender/kongruenz`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ urls: gueltig.slice(0, 10), begriffe }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) return toast.error(d?.error || "Prüfung fehlgeschlagen");
      onSeiten(d.seiten);
      toast.success(`${d.seiten.length} ${d.seiten.length === 1 ? "Seite" : "Seiten"} geprüft, mit „Plan speichern“ festhalten`);
    } catch {
      toast.error("Prüfung fehlgeschlagen");
    } finally {
      setPrueft(false);
    }
  }

  return (
    <Teil
      titel="Kongruenz der Zielseiten"
      text="Was die Anzeige verspricht, muss auf der Seite wieder auftauchen. Die Prüfung sucht die Begriffe im sichtbaren Text der Seite. Ein Treffer heißt nur: das Wort steht da, nicht, dass es gut steht."
      aktionen={
        <Button type="button" variant="outline" size="sm" disabled={prueft || urls.length === 0} onClick={() => void pruefen()}>
          {prueft && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />} Seiten prüfen
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {KONGRUENZ_FELDER.map((f) => (
          <label key={f} className="flex min-w-0 flex-col gap-1 text-[12px] text-slate-600">
            <span>{KONGRUENZ_LABEL[f]}</span>
            <Input
              className={feld}
              value={begriffe[f].join(", ")}
              placeholder="Begriffe, mit Komma"
              onChange={(e) => onBegriffe({ ...begriffe, [f]: liste(e.target.value) })}
            />
          </label>
        ))}
      </div>

      <div className="mt-4 space-y-2">
        <p className="text-[12px] font-medium text-slate-700">Zielseiten</p>
        {ausKampagnen.map((u) => (
          <p key={u} className="truncate text-[13px] text-slate-700" title={u}>
            {u} <span className="text-[11px] text-slate-500">aus den Kampagnen</span>
          </p>
        ))}
        {eigene.map((u, i) => (
          <div key={i} className="flex items-center gap-2">
            <Input className={feld} placeholder="https://" value={u} onChange={(e) => setEigene((l) => l.map((x, j) => (j === i ? e.target.value : x)))} aria-label={`Zielseite ${i + 1}`} />
            <Weg label="Zielseite entfernen" onClick={() => setEigene((l) => l.filter((_, j) => j !== i))} />
          </div>
        ))}
        <Dazu onClick={() => setEigene((l) => [...l, ""])}>Zielseite</Dazu>
      </div>

      {seiten.length > 0 && (
        <div className="mt-5 overflow-hidden">
          <table className="w-full text-[13px]">
            <thead className="border-b border-slate-200 text-left text-[12px] text-slate-500">
              <tr>
                <th className="py-2 pr-3 font-medium">Seite</th>
                {KONGRUENZ_FELDER.map((f) => (
                  <th key={f} className="py-2 px-1 text-center font-medium">
                    <span className="hidden sm:inline">{KONGRUENZ_LABEL[f]}</span>
                    <span className="sm:hidden">{KONGRUENZ_LABEL[f].slice(0, 3)}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {seiten.map((s) => {
                const fehlt = KONGRUENZ_FELDER.filter((f) => !s.treffer[f]?.gefunden);
                return (
                  <tr key={s.url} className="border-b border-slate-100 align-top">
                    <td className="w-full max-w-0 py-2 pr-3">
                      <button type="button" onClick={() => setOffen(offen === s.url ? null : s.url)} className="block max-w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300">
                        <span className="block truncate font-medium text-slate-900">{s.titel ?? s.url}</span>
                        <span className="block truncate text-[11px] text-slate-500">
                          {s.fehler ?? `geprüft ${zeitpunkt(s.geprueftAm)}${fehlt.length ? `, fehlt: ${fehlt.map((f) => KONGRUENZ_LABEL[f]).join(", ")}` : ", alles da"}`}
                        </span>
                      </button>
                      {offen === s.url && !s.fehler && (
                        <dl className="mt-2 space-y-1.5 text-[12px]">
                          {KONGRUENZ_FELDER.map((f) => (
                            <div key={f}>
                              <dt className="font-medium text-slate-700">
                                {KONGRUENZ_LABEL[f]}
                                {s.treffer[f]?.begriff ? ` („${s.treffer[f].begriff}“)` : ""}
                              </dt>
                              <dd className="text-slate-600">{s.treffer[f]?.ausschnitt ?? "nicht gefunden"}</dd>
                            </div>
                          ))}
                        </dl>
                      )}
                    </td>
                    {KONGRUENZ_FELDER.map((f: KongruenzFeld) => {
                      const t = s.treffer[f];
                      return (
                        <td key={f} className="py-2 px-1 text-center">
                          <span
                            aria-label={`${KONGRUENZ_LABEL[f]}: ${t?.gefunden ? "gefunden" : "nicht gefunden"}`}
                            className={cn("inline-flex h-6 w-6 items-center justify-center rounded-full", t?.gefunden ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-400")}
                          >
                            {t?.gefunden ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Minus className="h-3.5 w-3.5" aria-hidden />}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {seiten.length === 0 && urls.length === 0 && <Hinweis>Noch keine Zielseite. Kampagnen mit Zielseite im Board oder eine Adresse von Hand.</Hinweis>}
    </Teil>
  );
}
