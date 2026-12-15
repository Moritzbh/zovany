"use client";

/** Formular für einen Eintrag im Angle-Katalog: anlegen und bearbeiten. */

import { useId, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { AngleStatusHand, AngleTiefe, KatalogEingabe } from "@/types/angle-analyse";
import { AUSWAHL, STATUS_TEXT, STATUS_WERTE } from "./texte";

const leerZuNull = (s: string): string | null => (s.trim() ? s.trim() : null);

const TIEFE_MAX = 400;
const TIEFE_FELDER: { feld: keyof AngleTiefe; name: string; hilfe: string }[] = [
  { feld: "desire", name: "Verlangen", hilfe: "Als Ich-will-Satz des Käufers." },
  { feld: "schmerz", name: "Schmerz", hilfe: "Was heute wehtut, in seinen Worten." },
  { feld: "emotion", name: "Gefühl", hilfe: "Das Gefühl oder die Unsicherheit darunter." },
  { feld: "moment", name: "Auslöser", hilfe: "Die Situation, in der es ihm klar wird." },
  { feld: "beleg", name: "Beleg", hilfe: "Woran man es in Anzeige und Zielseite sieht." },
];

export function KatalogFormular({
  anfang,
  aktionText,
  mitStatus,
  onSpeichern,
  onAbbrechen,
}: {
  anfang?: KatalogEingabe;
  aktionText: string;
  /** Status von Hand und Notiz zeigen (beim Bearbeiten) */
  mitStatus?: boolean;
  onSpeichern: (e: KatalogEingabe) => Promise<void>;
  onAbbrechen?: () => void;
}) {
  const id = useId();
  const [name, setName] = useState(anfang?.name ?? "");
  const [kernaussage, setKernaussage] = useState(anfang?.kernaussage ?? "");
  const [avatar, setAvatar] = useState(anfang?.avatar ?? "");
  const [produkt, setProdukt] = useState(anfang?.produkt ?? "");
  const [tiefe, setTiefe] = useState<Record<keyof AngleTiefe, string>>({
    desire: anfang?.tiefe?.desire ?? "",
    schmerz: anfang?.tiefe?.schmerz ?? "",
    emotion: anfang?.tiefe?.emotion ?? "",
    moment: anfang?.tiefe?.moment ?? "",
    beleg: anfang?.tiefe?.beleg ?? "",
  });
  const [statusHand, setStatusHand] = useState<AngleStatusHand | "">(anfang?.statusHand ?? "");
  const [notiz, setNotiz] = useState(anfang?.notiz ?? "");
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);

  async function absenden(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setFehler("Der Angle braucht einen Namen.");
      return;
    }
    setLaeuft(true);
    setFehler(null);
    try {
      const eingabe: KatalogEingabe = {
        name: name.trim(),
        kernaussage: leerZuNull(kernaussage),
        avatar: leerZuNull(avatar),
        produkt: leerZuNull(produkt),
        tiefe: {
          desire: leerZuNull(tiefe.desire),
          schmerz: leerZuNull(tiefe.schmerz),
          emotion: leerZuNull(tiefe.emotion),
          moment: leerZuNull(tiefe.moment),
          beleg: leerZuNull(tiefe.beleg),
        },
      };
      if (mitStatus) {
        eingabe.statusHand = statusHand || null;
        eingabe.notiz = leerZuNull(notiz);
      }
      await onSpeichern(eingabe);
    } catch (err) {
      setFehler(err instanceof Error ? err.message : "Speichern fehlgeschlagen");
    } finally {
      setLaeuft(false);
    }
  }

  return (
    <form onSubmit={absenden} className="max-w-xl space-y-4" noValidate>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-name`}>Name</Label>
        <Input
          id={`${id}-name`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-invalid={!!fehler && !name.trim()}
          autoComplete="off"
          maxLength={80}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-kern`}>Kernaussage</Label>
        <Textarea
          id={`${id}-kern`}
          value={kernaussage}
          onChange={(e) => setKernaussage(e.target.value)}
          rows={2}
          aria-describedby={`${id}-kern-hilfe`}
        />
        <p id={`${id}-kern-hilfe`} className="text-[12px] text-slate-500">
          Das Argument in einem Satz: warum soll jemand kaufen?
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-avatar`}>Avatar</Label>
          <Input id={`${id}-avatar`} value={avatar} onChange={(e) => setAvatar(e.target.value)} autoComplete="off" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-produkt`}>Produkt</Label>
          <Input id={`${id}-produkt`} value={produkt} onChange={(e) => setProdukt(e.target.value)} autoComplete="off" />
        </div>
      </div>
      <fieldset className="space-y-4 border-t border-slate-100 pt-4">
        <legend className="float-left mb-1 w-full text-[13px] font-semibold text-slate-900">Tiefe</legend>
        <p className="clear-both text-[12px] text-slate-500">Was unter dem Angle liegt. Alle Felder sind freiwillig.</p>
        {TIEFE_FELDER.map((f) => (
          <div key={f.feld} className="space-y-1.5">
            <Label htmlFor={`${id}-${f.feld}`}>{f.name}</Label>
            <Textarea
              id={`${id}-${f.feld}`}
              value={tiefe[f.feld]}
              onChange={(e) => setTiefe((t) => ({ ...t, [f.feld]: e.target.value }))}
              rows={2}
              maxLength={TIEFE_MAX}
              aria-describedby={`${id}-${f.feld}-hilfe`}
            />
            <p id={`${id}-${f.feld}-hilfe`} className="text-[12px] text-slate-500">
              {f.hilfe}
            </p>
          </div>
        ))}
      </fieldset>
      {mitStatus && (
        <>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-status`}>Status von Hand</Label>
            <select
              id={`${id}-status`}
              className={AUSWAHL}
              value={statusHand}
              onChange={(e) => setStatusHand(e.target.value as AngleStatusHand | "")}
              aria-describedby={`${id}-status-hilfe`}
            >
              <option value="">Kein Status, das Urteil aus den Zahlen gilt</option>
              {STATUS_WERTE.map((s) => (
                <option key={s} value={s}>
                  {STATUS_TEXT[s]}
                </option>
              ))}
            </select>
            <p id={`${id}-status-hilfe`} className="text-[12px] text-slate-500">
              Steht in der Tabelle vor dem Urteil. Das Urteil aus den Zahlen bleibt sichtbar.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-notiz`}>Notiz</Label>
            <Textarea id={`${id}-notiz`} value={notiz} onChange={(e) => setNotiz(e.target.value)} rows={3} />
          </div>
        </>
      )}
      {fehler && (
        <p role="alert" className="text-[13px] text-red-700">
          {fehler}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={laeuft}>
          {laeuft && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />}
          {aktionText}
        </Button>
        {onAbbrechen && (
          <Button type="button" variant="ghost" size="sm" onClick={onAbbrechen} disabled={laeuft}>
            Abbrechen
          </Button>
        )}
      </div>
    </form>
  );
}
