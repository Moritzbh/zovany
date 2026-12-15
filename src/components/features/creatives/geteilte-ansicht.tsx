"use client";

/**
 * Öffentliche Seite eines geteilten Links: Titel, Brand, Stand und Notiz oben, darunter dieselbe Ansicht wie in der App
 * (eingefroren, Filter und Sortierung wirken nur im Browser), unten die Kommentare. Kommentieren ohne Konto, mit Name.
 */

import { useCallback, useState } from "react";
import { toast } from "sonner";
import { AppTheme } from "@/components/flaeche/theme-provider";
import { Abschnitt } from "@/components/app/baukasten";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { tag, zeitpunkt } from "@/components/features/werkzeuge/format";
import type { Ansicht } from "@/lib/creative-ansicht";
import type { SnapshotOeffentlich } from "@/services/creative-snapshot-service";
import type { VideoAnalyseDetail } from "@/types/creatives";
import { Inhalt } from "./creatives-seite";

type Kommentar = SnapshotOeffentlich["kommentare"][number];

export function GeteilteAnsicht({ token, snapshot }: { token: string; snapshot: SnapshotOeffentlich }) {
  const { daten } = snapshot;
  const [ansicht, setAnsicht] = useState<Ansicht>(daten.ansicht);
  const [kommentare, setKommentare] = useState<Kommentar[]>(snapshot.kommentare);
  const titelJe = new Map(daten.analyse.zeilen.map((z) => [z.creativeKey, z.titel]));
  const ladeVideo = useCallback(async (k: string): Promise<VideoAnalyseDetail | null> => daten.videos[k] ?? {
    status: "offen", dauerSek: null, sprache: null, hookText: null, hookBild: null, hookTyp: null, format: null, transkript: [], szenen: [], merkmale: null, analysiertAm: null,
  }, [daten.videos]);

  return (
    <AppTheme>
      <div data-zv-app className="min-h-screen bg-slate-50">
        <main data-flaeche="galerie" className="min-h-screen">
          <div className="mx-auto max-w-[1400px] px-4 pb-24 pt-8 sm:px-8 sm:pt-12">
            <header className="mb-8">
              <h1 className="text-[24px] font-semibold tracking-tight text-slate-900">{snapshot.titel}</h1>
              <p className="mt-1 text-[14px] text-slate-500">
                {snapshot.brand}, Stand {zeitpunkt(snapshot.erstelltAm)}, Zeitraum {tag(daten.analyse.zeitraum.von)} bis {tag(daten.analyse.zeitraum.bis)}. Geteilt aus Zovany, die Zahlen
                ändern sich nicht mehr.
              </p>
              {snapshot.notiz && <p className="mt-4 max-w-[68ch] whitespace-pre-line text-[14px] leading-relaxed text-slate-800">{snapshot.notiz}</p>}
            </header>

            <Inhalt
              daten={daten.analyse}
              laedt={false}
              fehler={null}
              onNeu={() => {}}
              ansicht={ansicht}
              onAnsicht={(a) => setAnsicht((x) => ({ ...x, ...a }))}
              ladeVideo={ladeVideo}
              profitAusgeblendet={snapshot.ohneProfit}
            />

            <Abschnitt titel="Kommentare" text="Sichtbar für alle, die diesen Link haben." className="mt-10">
              {kommentare.length === 0 ? (
                <p className="mb-6 text-[13px] text-slate-500">Noch keine Kommentare.</p>
              ) : (
                <ol className="mb-8 max-w-[68ch] space-y-5">
                  {kommentare.map((k) => (
                    <li key={k.id}>
                      <p className="text-[12px] text-slate-500">
                        <span className="font-medium text-slate-800">{k.name}</span>, {zeitpunkt(k.erstelltAm)}
                        {k.creativeKey && titelJe.get(k.creativeKey) && <> zu „{titelJe.get(k.creativeKey)}“</>}
                      </p>
                      <p className="mt-1 whitespace-pre-line text-[14px] leading-relaxed text-slate-800">{k.text}</p>
                    </li>
                  ))}
                </ol>
              )}
              <KommentarFormular token={token} creatives={daten.analyse.zeilen.map((z) => ({ key: z.creativeKey, titel: z.anzeigen[0]?.name ? `${z.titel} (${z.anzeigen[0].name})` : z.titel }))} onNeu={(k) => setKommentare((x) => [...x, k])} />
            </Abschnitt>
          </div>
        </main>
      </div>
    </AppTheme>
  );
}

function KommentarFormular({ token, creatives, onNeu }: { token: string; creatives: { key: string; titel: string }[]; onNeu: (k: Kommentar) => void }) {
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [creative, setCreative] = useState("");
  const [falle, setFalle] = useState("");
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);

  async function senden() {
    setLaeuft(true);
    setFehler(null);
    try {
      const res = await fetch(`/api/geteilt/${encodeURIComponent(token)}/kommentar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, text, creativeKey: creative || undefined, website: falle }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Kommentar konnte nicht gespeichert werden.");
      if (d.id) onNeu(d as Kommentar);
      setText("");
      toast.success("Kommentar gespeichert");
    } catch (e) {
      setFehler(e instanceof Error ? e.message : "Kommentar konnte nicht gespeichert werden.");
    } finally {
      setLaeuft(false);
    }
  }

  return (
    <form
      className="max-w-[68ch] space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void senden();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="kommentar-name">Dein Name</Label>
          <Input id="kommentar-name" value={name} maxLength={60} required autoComplete="name" onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="kommentar-creative">Zu einem Creative, optional</Label>
          <select
            id="kommentar-creative"
            value={creative}
            onChange={(e) => setCreative(e.target.value)}
            className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-[13px] text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
          >
            <option value="">Allgemein</option>
            {creatives.map((c) => (
              <option key={c.key} value={c.key}>
                {c.titel.slice(0, 110)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="kommentar-text">Kommentar</Label>
        <Textarea id="kommentar-text" value={text} maxLength={1000} rows={4} required onChange={(e) => setText(e.target.value)} />
      </div>
      {/* Für Menschen unsichtbar: füllt nur ein Bot aus */}
      <div aria-hidden className="absolute -left-[9999px]">
        <label htmlFor="kommentar-website">Website</label>
        <input id="kommentar-website" tabIndex={-1} autoComplete="off" value={falle} onChange={(e) => setFalle(e.target.value)} />
      </div>
      {fehler && <p role="alert" className="text-[13px] text-red-700">{fehler}</p>}
      <Button type="submit" disabled={laeuft}>
        {laeuft ? "Speichere …" : "Kommentar senden"}
      </Button>
    </form>
  );
}
