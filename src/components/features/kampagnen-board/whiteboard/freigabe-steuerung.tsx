"use client";

/**
 * WHITEBOARD · Freigabe eines Creatives: Freigeben (mit Rückfrage), Änderung anfragen (mit Text), freigegebene
 * pausiert zu Meta hochladen. Steht auf der Creative-Karte und unten in der Detailansicht.
 */

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { CLIENT_PORTAL_ENABLED } from "@/config/features";
import { cn } from "@/lib/utils";
import type { CreativeKarte } from "@/types/whiteboard";
import type { PillTon } from "../bausteine";
import { BEDIENUNG, SCROLLBEREICH, useWb } from "./teile";

export const FREIGABE_STATUS: Record<string, { text: string; ton: PillTon }> = {
  changes_requested: { text: "Änderung angefragt", ton: "hinweis" },
  pending_client: { text: CLIENT_PORTAL_ENABLED ? "wartet auf Kunde" : "wartet auf Freigabe", ton: "plan" },
  approved: { text: "freigegeben", ton: "live" },
};

export function freigabeStatus(c: CreativeKarte): { text: string; ton: PillTon } | undefined {
  if (c.approvalStatus === "approved" && c.uploadStatus === "failed") return { text: "Upload fehlgeschlagen", ton: "schlecht" };
  return FREIGABE_STATUS[c.approvalStatus];
}

export function FreigabeSteuerung({ c, className }: { c: CreativeKarte; className?: string }) {
  const { wb, neuLaden } = useWb();
  const [modus, setModus] = useState<"ruhe" | "freigeben" | "aendern" | "hochladen">("ruhe");
  const [text, setText] = useState("");
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const freigegeben = c.approvalStatus === "approved";
  const titel = c.name || "Creative";
  const knopf = cn(BEDIENUNG, "h-10 flex-1 rounded-none");
  const dunkel = cn(knopf, "bg-slate-900 text-white hover:bg-slate-800");

  function modusSetzen(m: typeof modus) {
    setFehler(null);
    setModus(m);
  }

  async function freigeben() {
    setLaeuft(true);
    setFehler(null);
    const r = await wb.freigeben([c.id]);
    setLaeuft(false);
    if (r.ok.length) {
      toast.success(wb.freigabeLaedtHoch ? `${titel} freigegeben, wird pausiert zu Meta hochgeladen` : `${titel} freigegeben. Hochladen über „Pausiert zu Meta hochladen“.`);
      setModus("ruhe");
      neuLaden();
    } else setFehler(r.fehler[0]?.fehler ?? "Freigabe fehlgeschlagen.");
  }

  async function hochladen() {
    setLaeuft(true);
    setFehler(null);
    const r = await wb.hochladen(c.id);
    setLaeuft(false);
    if (r.ok) {
      toast.success(`${titel} pausiert im Werbekonto angelegt. Aktivieren im Ads Manager.`);
      setModus("ruhe");
      neuLaden();
    } else setFehler(r.fehler ?? "Upload fehlgeschlagen.");
  }

  async function anfragen() {
    const t = text.trim();
    if (!t) {
      setFehler("Bitte kurz schreiben, was anders werden soll.");
      return;
    }
    setLaeuft(true);
    setFehler(null);
    try {
      await wb.aenderungAnfragen(c.id, t);
      toast.success("Änderung angefragt");
      setModus("ruhe");
      setText("");
      neuLaden();
    } catch (e) {
      setFehler(e instanceof Error ? e.message : "Änderung nicht angefragt.");
    } finally {
      setLaeuft(false);
    }
  }

  return (
    <div className={className}>
      {modus === "ruhe" && !freigegeben && (
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" className={cn(knopf, "border-(--wb-rand)")} onClick={() => modusSetzen("aendern")}>
            Änderung anfragen
          </Button>
          <Button type="button" size="sm" className={dunkel} onClick={() => modusSetzen("freigeben")}>
            Freigeben
          </Button>
        </div>
      )}
      {modus === "ruhe" && freigegeben && (
        <Button type="button" size="sm" className={cn(dunkel, "w-full")} onClick={() => modusSetzen("hochladen")}>
          Pausiert zu Meta hochladen
        </Button>
      )}
      {modus === "freigeben" && (
        <div role="group" aria-label={`${titel} freigeben?`} className="space-y-2">
          <p className="text-[13px] leading-[18px] text-(--wb-tinte)">
            {wb.freigabeLaedtHoch ? (
              <>
                <span className="font-semibold">Freigeben?</span> Das lädt die Anzeige pausiert zu Meta hoch.
              </>
            ) : (
              "Freigeben markiert das Creative als freigegeben. Hochgeladen wird es erst mit „Pausiert zu Meta hochladen“."
            )}
          </p>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" size="sm" className={knopf} disabled={laeuft} onClick={() => modusSetzen("ruhe")}>
              Abbrechen
            </Button>
            <Button type="button" size="sm" autoFocus className={dunkel} disabled={laeuft} onClick={() => void freigeben()}>
              {laeuft && <Loader2 className="animate-spin" />} Ja, freigeben
            </Button>
          </div>
        </div>
      )}
      {modus === "hochladen" && (
        <div role="group" aria-label={`${titel} pausiert zu Meta hochladen?`} className="space-y-2">
          <p className="text-[13px] leading-[18px] text-(--wb-tinte)">{laeuft ? "Lädt hoch. Bei Videos kann das bis zu drei Minuten dauern, bitte die Seite offen lassen." : "Legt die Anzeige pausiert im Werbekonto an. Aktivieren musst du sie selbst im Ads Manager."}</p>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" size="sm" className={knopf} disabled={laeuft} onClick={() => modusSetzen("ruhe")}>
              Abbrechen
            </Button>
            <Button type="button" size="sm" autoFocus className={dunkel} disabled={laeuft} onClick={() => void hochladen()}>
              {laeuft && <Loader2 className="animate-spin" />} {laeuft ? "Lädt hoch …" : "Ja, hochladen"}
            </Button>
          </div>
        </div>
      )}
      {modus === "aendern" && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            void anfragen();
          }}
        >
          <label className="block text-xs font-medium text-(--wb-tinte)" htmlFor={`aenderung-${c.id}`}>
            Was soll anders werden?
          </label>
          <textarea
            id={`aenderung-${c.id}`}
            value={text}
            autoFocus
            onChange={(e) => setText(e.target.value)}
            rows={3}
            maxLength={4000}
            placeholder="z. B. Hook direkter, Produkt früher zeigen"
            className={cn(SCROLLBEREICH, "block w-full resize-none border border-(--wb-rand)/40 bg-(--wb-karte) px-2 py-1.5 text-sm text-(--wb-tinte) placeholder:text-(--wb-tinte)/60 focus-visible:border-(--wb-rand) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600")}
          />
          <div className="flex gap-2">
            <Button type="button" variant="ghost" size="sm" className={knopf} disabled={laeuft} onClick={() => modusSetzen("ruhe")}>
              Abbrechen
            </Button>
            <Button type="submit" size="sm" className={dunkel} disabled={laeuft}>
              {laeuft && <Loader2 className="animate-spin" />} Anfrage senden
            </Button>
          </div>
        </form>
      )}
      {fehler && (
        <p role="alert" className="mt-2 text-xs text-red-800 [overflow-wrap:anywhere]">
          {fehler}
        </p>
      )}
    </div>
  );
}
