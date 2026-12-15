"use client";

/**
 * SEITEN-FUNNEL · PostHog verbinden: Region, Projekt-ID, Personal API Key (nur Lesen von Abfragen, `query:read`).
 * Prüft mit dem Schema aus dem Vertrag, bevor gesendet wird. Nach dem Verbinden stößt die Seite den Import an.
 */

import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { PosthogVerbindenSchema, type PosthogVerbindungAnsicht } from "@/types/seiten-funnel";
import { Feld } from "../bausteine";
import { DialogRahmen } from "../dialog-rahmen";
import { posthogVerbinden } from "./daten";

type Region = "eu" | "us";
const REGIONEN: readonly (readonly [Region, string])[] = [
  ["eu", "EU"],
  ["us", "US"],
];

export function PosthogVerbindenDialog({
  clientId,
  kunde,
  vorher,
  onSchliessen,
  onVerbunden,
}: {
  clientId: string;
  kunde?: string;
  vorher?: PosthogVerbindungAnsicht | null;
  onSchliessen: () => void;
  onVerbunden: (v: PosthogVerbindungAnsicht) => void | Promise<void>;
}) {
  const [region, setRegion] = useState<Region>(vorher?.region ?? "eu");
  const [projektId, setProjektId] = useState(vorher?.projektId ?? "");
  const [apiKey, setApiKey] = useState("");
  const [falsch, setFalsch] = useState<{ projektId?: boolean; apiKey?: boolean }>({});

  async function speichern(): Promise<string | void> {
    const eingabe = { region, projektId: projektId.trim(), apiKey: apiKey.trim() };
    const p = PosthogVerbindenSchema.safeParse(eingabe);
    if (!p.success) {
      const felder = new Set(p.error.issues.map((i) => String(i.path[0])));
      setFalsch({ projektId: felder.has("projektId"), apiKey: felder.has("apiKey") });
      const teile: string[] = [];
      if (felder.has("projektId")) teile.push("Die Projekt-ID besteht nur aus Ziffern, z. B. 84213.");
      if (felder.has("apiKey")) teile.push("Der Personal API Key beginnt mit phx_ und ist rund 40 Zeichen lang.");
      return teile.join(" ") || "Bitte die Angaben prüfen.";
    }
    setFalsch({});
    const v = await posthogVerbinden(clientId, p.data);
    await onVerbunden(v);
  }

  const schluesselSeite = `https://${region}.posthog.com/settings/user-api-keys`;

  return (
    <DialogRahmen
      offen
      breit={false}
      onSchliessen={onSchliessen}
      titel={vorher?.verbunden ? "PostHog-Verbindung ändern" : "PostHog verbinden"}
      beschreibung={`Zovany liest daraus je Anzeige, wie weit die Besucher${kunde ? ` von ${kunde}` : ""} auf der Seite kommen. Klicks, Heatmap und Aufnahmen bleiben in PostHog.`}
      speichernText="Verbinden und importieren"
      onSpeichern={speichern}
    >
      <fieldset className="min-w-0 space-y-1">
        <legend className="mb-1 block text-xs font-medium text-slate-600">Region</legend>
        <div role="radiogroup" aria-label="Region" className="flex w-fit rounded-lg bg-slate-100 p-1">
          {REGIONEN.map(([r, l]) => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={region === r}
              onClick={() => setRegion(r)}
              className={cn(
                "min-h-9 min-w-16 rounded-md px-4 text-sm font-medium text-slate-600 transition-colors hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400",
                region === r && "bg-white text-slate-900 shadow-sm"
              )}
            >
              {l}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">Steht in der Adresse deines Projekts: eu.posthog.com oder us.posthog.com.</p>
      </fieldset>

      <Feld label="Projekt-ID" hinweis="In PostHog unter Projekteinstellungen, auch in der Adresse nach /project/.">
        {(id) => (
          <Input
            id={id}
            inputMode="numeric"
            autoComplete="off"
            value={projektId}
            aria-invalid={falsch.projektId || undefined}
            onChange={(e) => setProjektId(e.target.value)}
            placeholder="z. B. 84213"
            className="tabular-nums"
          />
        )}
      </Feld>

      <div className="min-w-0 space-y-1">
        <Feld label="Personal API Key">
          {(id) => (
            <Input
              id={id}
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={apiKey}
              aria-invalid={falsch.apiKey || undefined}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="phx_"
              className="font-mono"
            />
          )}
        </Feld>
        <div className="space-y-1.5 rounded-lg bg-slate-50 px-3 py-2.5 text-xs leading-5 text-slate-700">
          <p>
            Anlegen in PostHog: Profilbild oben rechts, <span className="font-medium">Account settings</span>, <span className="font-medium">Personal API keys</span>, <span className="font-medium">Create personal API key</span>.
          </p>
          <p>
            Recht: nur <span className="font-mono font-medium">query:read</span> (Query, Read), beschränkt auf dieses Projekt. Mehr braucht Zovany nicht. Der Schlüssel wird danach nicht mehr angezeigt.
          </p>
          <a href={schluesselSeite} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-indigo-700 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300">
            Personal API keys in PostHog öffnen <ExternalLink className="size-3" aria-hidden />
          </a>
        </div>
      </div>
    </DialogRahmen>
  );
}
