"use client";

/**
 * Zuordnung über den Claude-Connector: öffnet Claude Code (oder den Claude-Chat) mit fertigem Prompt. Claude liest
 * die Anzeigen über den Zovany-Connector (angle_anzeigen_lesen), bildet den Katalog und schreibt mit angles_zuordnen
 * zurück. Das läuft über das Claude-Abo des Nutzers, Zovany braucht dafür keinen Anthropic-Schlüssel.
 * Die Links füllen den Prompt nur vor; abgeschickt wird erst, wenn der Nutzer in Claude Enter drückt.
 */

import { useState } from "react";
import { toast } from "sonner";
import { Check, Copy } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useAktiveBrand } from "@/components/layout/brand-provider";
import { ApiZugangDialog } from "@/components/features/kampagnen-board/matrix/api-zugang-dialog";
import { TEXTLINK } from "./texte";

export function konnektorPrompt(brand: string, clientId: string, tage: number): string {
  return [
    `Analysiere über den Zovany-Connector die Meta-Anzeigen der Brand „${brand}“ und ordne sie ihren Angles zu (kunde_id ${clientId}, Zeitraum ${tage} Tage). Arbeite wie ein Creative Strategist, gründlich statt schnell.`,
    "",
    "Was ein Angle ist: die Geschichte, die ein tiefes Verlangen des Avatars auslöst. Er trifft ein Bedürfnis, einen Schmerzpunkt oder eine emotionale Unsicherheit eines bestimmten Menschen in einer bestimmten Situation. Ein Sachargument (im Labor gemessen, günstiger, leichter) ist nur der Beleg, nie der Angle. Frag bei jedem Argument so lange „und warum ist ihm das wichtig?“, bis du beim Gefühl bist. Hook, Format, Creator, Kampagne und Angebot sind keine Angles.",
    "",
    "Ablauf:",
    `1. angle_anzeigen_lesen mit kunde_id und tage ${tage} aufrufen, mit ab = naechste_ab wiederholen, bis offen 0 ist. Halte dich an die mitgelieferten Regeln.`,
    "2. Je Anzeige den ganzen Funnel lesen: zuerst das Bild (wer ist zu sehen, welche Situation, welches Gefühl, welcher Text im Bild), dann alle Textvarianten, dann die Zielseite (welches Versprechen, welcher Avatar, passt sie zur Anzeige), dann die Zahlen (Klickrate, Warenkorb je Klick, Käufe).",
    "3. Wenn PostHog verbunden ist, zusätzlich seiten_analyse_lesen: löst die Zielseite ein, was die Anzeige verspricht?",
    "4. Katalog mit 4 bis 10 Angles bilden. Je Angle: Name (höchstens 4 Wörter, benennt Verlangen oder Schmerz), Kernaussage in der Stimme des Käufers, Avatar als konkreter Mensch mit Situation, Verlangen als „Ich will …“-Satz, Schmerz, Gefühl, Auslöser-Moment, Beleg aus Bild, Text oder Seite. Die Angles müssen sich in Avatar, Verlangen oder Gefühl unterscheiden. Haben alle denselben Avatar, sieh dir Bilder und Seiten noch einmal an.",
    "5. Jede Anzeige genau einem Angle zuordnen, mit Konfidenz und einem Satz Begründung, der Bild oder Text zitiert.",
    "6. Zeig mir zuerst den Katalog als Tabelle (Angle, Avatar, Verlangen, Schmerz, Gefühl, Auslöser, Beleg, Anzeigen, Ausgaben, Käufe) und darunter die Zuordnung je Anzeige. Nenne Brüche zwischen Anzeige und Zielseite. Warte auf mein OK oder meine Korrekturen.",
    "7. Nach meinem OK einmal angles_zuordnen aufrufen, mit allen Feldern je Angle.",
    `8. angle_bilanz_lesen mit tage ${tage} aufrufen und zusammenfassen: welches Verlangen trägt, wo gibt es Signale, welche Angles und Avatare sind noch ungetestet, was sind die nächsten Tests. Immer mit Zahlen und Quelle.`,
    "",
    "Nichts erfinden. Was Bild, Text und Seite nicht hergeben, bleibt leer. Bei Videos liegt nur das Standbild vor: sag das dazu und setz die Konfidenz niedriger.",
  ].join("\n");
}

export function KonnektorZuordnung({ clientId, tage, onFertig }: { clientId: string; tage: number; onFertig: () => void }) {
  const { brand } = useAktiveBrand();
  const [kopiert, setKopiert] = useState(false);
  const [verbinden, setVerbinden] = useState(false);
  const [geoeffnet, setGeoeffnet] = useState(false);
  const prompt = konnektorPrompt(brand?.name ?? "Brand", clientId, tage);
  const q = encodeURIComponent(prompt);

  async function kopieren() {
    try {
      await navigator.clipboard.writeText(prompt);
      setKopiert(true);
      toast.success("Prompt kopiert");
      setTimeout(() => setKopiert(false), 2000);
    } catch {
      toast.error("Kopieren nicht möglich, bitte im Feld markieren und kopieren");
    }
  }

  return (
    <section aria-label="Über Claude zuordnen" className="space-y-3 border-t border-slate-100 pt-6">
      <div>
        <h3 className="text-[14px] font-semibold text-slate-900">Über Claude zuordnen</h3>
        <p className="mt-1 max-w-[70ch] text-[13px] leading-relaxed text-slate-700">
          Claude liest Texte und Bilder deiner Anzeigen über den Zovany-Connector, schlägt Angles vor und schreibt die Zuordnung nach deinem OK
          zurück. Das läuft über dein Claude-Abo, ein Anthropic-Schlüssel in Zovany ist dafür nicht nötig.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <a href={`claude://code/new?q=${q}`} onClick={() => setGeoeffnet(true)} className={buttonVariants({ size: "sm" })}>
          In Claude Code öffnen
        </a>
        <a href={`claude://claude.ai/new?q=${q}`} onClick={() => setGeoeffnet(true)} className={buttonVariants({ size: "sm", variant: "outline" })}>
          Im Claude-Chat öffnen
        </a>
        <Button type="button" size="sm" variant="outline" onClick={kopieren}>
          {kopiert ? <Check aria-hidden /> : <Copy aria-hidden />} {kopiert ? "Kopiert" : "Prompt kopieren"}
        </Button>
      </div>

      <p className="max-w-[70ch] text-[12px] leading-relaxed text-slate-500">
        Der Prompt steht fertig im Eingabefeld, du schickst ihn mit Enter ab. Die Knöpfe brauchen die Claude-App auf diesem Rechner und den
        verbundenen Zovany-Connector.{" "}
        <button type="button" onClick={() => setVerbinden(true)} className={cn(TEXTLINK, "text-[12px]")}>
          Connector verbinden
        </button>
      </p>

      <details className="text-[12px] text-slate-600">
        <summary className="cursor-pointer select-none text-slate-500 hover:text-slate-700">Prompt ansehen</summary>
        <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 font-sans leading-relaxed text-slate-700">{prompt}</pre>
      </details>

      {geoeffnet && (
        <div className="flex flex-wrap items-center gap-3 border-l-2 border-slate-300 pl-3">
          <p className="min-w-0 flex-1 basis-64 text-[13px] text-slate-700">Wenn Claude fertig ist, lade die Bilanz neu. Die Zuordnung steht dann hier.</p>
          <Button type="button" size="sm" variant="outline" onClick={onFertig}>
            Bilanz neu laden
          </Button>
        </div>
      )}

      {verbinden && <ApiZugangDialog clientId={clientId} onSchliessen={() => setVerbinden(false)} />}
    </section>
  );
}
