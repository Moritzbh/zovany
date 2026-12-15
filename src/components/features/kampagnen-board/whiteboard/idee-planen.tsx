"use client";

/**
 * WHITEBOARD · Idee planen: legt aus einem Ideen-Zettel eine Anzeige als Entwurf im Plan an, in einem gewählten
 * Ad Set oder in einer neuen Entwurfs-Kampagne. Der Server übernimmt Titel, Angle, Hook und Text.
 */

import { useState } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import type { ZettelInhalt } from "@/types/whiteboard";
import { Auswahl, Feld } from "../bausteine";
import { DialogRahmen } from "../dialog-rahmen";
import { useBoard } from "../kontext";
import { alleKennungen, kennungVorschlagen } from "../plan-ansicht";

const NEU = "__neu__";

export function IdeePlanenDialog({ schluessel, inhalt, onSchliessen }: { schluessel: string; inhalt: ZettelInhalt; onSchliessen: () => void }) {
  const { doc, ansicht, board, clientId } = useBoard();
  // Ad Sets aus noch nicht gestarteten Kampagnen zuerst: dorthin gehört eine neue Idee meistens
  const laeuft = new Set(ansicht.kampagnen.filter((k) => k.planId && (k.status === "live" || k.status === "pausiert" || k.status === "archiviert")).map((k) => k.planId));
  const adsets = [...doc.kampagnen]
    .sort((a, b) => Number(laeuft.has(a.id)) - Number(laeuft.has(b.id)))
    .flatMap((k) => k.adsets.map((s) => [s.id, `${k.name}, ${s.name}`] as const));
  const [ziel, setZiel] = useState<string>(adsets[0]?.[0] ?? NEU);
  const [kennung, setKennung] = useState(() => kennungVorschlagen(doc, ansicht.client.name));

  return (
    <DialogRahmen
      offen
      breit={false}
      onSchliessen={onSchliessen}
      titel="Idee planen"
      beschreibung={`Legt „${inhalt.titel.trim() || "diese Idee"}“ als Anzeige im Entwurf an. Titel, Angle, Hook und Text kommen mit.`}
      speichernText="Als Entwurf anlegen"
      onSpeichern={async () => {
        const k = kennung.trim();
        if (!k || /\s/.test(k)) return "Bitte eine Kennung ohne Leerzeichen eintragen, z. B. HE-12.";
        if (alleKennungen(doc).some((x) => x.trim().toLowerCase() === k.toLowerCase())) return `Die Kennung ${k} gibt es im Plan schon.`;
        const r = await board.planAktion(async (version) => {
          const res = await fetch(`/api/clients/${clientId}/whiteboard/ideen/${encodeURIComponent(schluessel)}/planen`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ adsetId: ziel === NEU ? null : ziel, kennung: k, version }),
          });
          const d = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
          if (res.status === 409) return "konflikt" as const;
          if (!res.ok) throw new Error(d.error || d.message || "Die Idee konnte nicht geplant werden.");
          return "ok" as const;
        });
        if (r === "konflikt") return "Der Plan wurde gerade geändert. Die Seite lädt den neuen Stand, danach bitte nochmal planen.";
        toast.success(`${k} als Entwurf im Plan`);
      }}
    >
      <Feld label="Wohin" hinweis={adsets.length ? undefined : "Im Plan gibt es noch kein Ad Set, deshalb eine neue Entwurfs-Kampagne."}>
        {(id) => <Auswahl id={id} value={ziel} onChange={setZiel} optionen={[...adsets, [NEU, "Neue Entwurfs-Kampagne"] as const]} />}
      </Feld>
      <Feld label="Kennung" hinweis="Steht vorne im Anzeigennamen und ist der utm_content.">
        {(id) => <Input id={id} value={kennung} onChange={(e) => setKennung(e.target.value)} autoFocus />}
      </Feld>
    </DialogRahmen>
  );
}
