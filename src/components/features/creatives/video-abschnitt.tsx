"use client";

/**
 * „Im Video“ im Detail-Panel: was Gemini im Video sieht und hört. Hook der ersten drei Sekunden oben (dort entscheidet
 * sich der Hook Score), darunter Format und Merkmale, zugeklappt Transkript, Szenen und Texteinblendungen.
 * Eine Zeitmarke springt im Video an die Stelle.
 */

import { useEffect, useState } from "react";
import { Aufklapper, LadeZeile } from "@/components/features/werkzeuge/zustaende";
import type { VideoAnalyseDetail } from "@/types/creatives";

/** Erst ganz runden, dann teilen: sonst wird aus 59,6 s „0:60“ */
const zeit = (s: number) => {
  const t = Math.max(0, Math.round(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

function springe(videoId: string, sek: number) {
  const v = document.getElementById(videoId) as HTMLVideoElement | null;
  if (!v) return;
  v.currentTime = sek;
  void v.play().catch(() => {});
  v.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function Zeitmarke({ sek, videoId, hatVideo }: { sek: number; videoId: string; hatVideo: boolean }) {
  // Ohne abspielbares Video (keine sichere Adresse) ist die Zeitmarke nur Text
  if (!hatVideo) return <span className="min-h-6 shrink-0 font-mono text-[12px] tabular-nums text-slate-500">{zeit(sek)}</span>;
  return (
    <button
      type="button"
      onClick={() => springe(videoId, sek)}
      className="min-h-6 shrink-0 rounded-sm font-mono text-[12px] tabular-nums text-slate-500 underline decoration-slate-300 underline-offset-4 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
    >
      {zeit(sek)}
      <span className="sr-only"> im Video abspielen</span>
    </button>
  );
}

export function VideoAbschnitt({ creativeKey, videoId, hatVideo, lade }: { creativeKey: string; videoId: string; hatVideo: boolean; lade: (key: string) => Promise<VideoAnalyseDetail | null> }) {
  const [runde, setRunde] = useState(0);
  const [d, setD] = useState<VideoAnalyseDetail | null | "fehler">(null);
  const [fuer, setFuer] = useState(creativeKey);
  // Beim Wechsel des Creatives neu laden (Zustand beim Rendern nachführen statt im Effekt)
  if (fuer !== creativeKey) {
    setFuer(creativeKey);
    setD(null);
  }
  useEffect(() => {
    let aktiv = true;
    lade(creativeKey)
      .then((x) => aktiv && setD(x ?? "fehler"))
      .catch(() => aktiv && setD("fehler"));
    return () => {
      aktiv = false;
    };
  }, [creativeKey, lade, runde]);

  if (d === null) return <LadeZeile text="Lade Videoanalyse …" />;
  if (d === "fehler")
    return (
      <p className="text-[13px] text-slate-500">
        Die Videoanalyse konnte nicht geladen werden.{" "}
        <button
          type="button"
          onClick={() => {
            setD(null);
            setRunde((r) => r + 1);
          }}
          className="font-medium text-slate-700 underline underline-offset-4 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300 rounded-sm"
        >
          Erneut laden
        </button>
      </p>
    );
  if (d.status === "offen")
    return <p className="text-[13px] text-slate-500">Noch nicht analysiert. Zovany analysiert Videos mit Ausgaben in den letzten 90 Tagen alle drei Stunden.</p>;
  if (d.status === "laeuft") return <p className="text-[13px] text-slate-500">Die Analyse läuft gerade. Schau in ein paar Minuten wieder rein.</p>;
  if (d.status === "fehler")
    return (
      <p className="text-[13px] text-slate-500">
        {d.endgueltig
          ? "Das Video ließ sich nicht analysieren, zum Beispiel weil es zu groß ist."
          : "Das Video ließ sich diesmal nicht analysieren. Zovany versucht es beim nächsten Lauf erneut."}
      </p>
    );

  const m = d.merkmale ?? {};
  const merkmale: [string, string][] = [
    ["Format", d.format ?? ""],
    ["Hook-Typ", d.hookTyp ?? ""],
    ["Sprecher", m.sprecher ?? ""],
    ["Produkt zu sehen ab", m.produktAbSek === undefined || m.produktAbSek < 0 ? "nie" : `Sekunde ${Math.round(m.produktAbSek)}`],
    ["Untertitel", m.untertitel ? "ja" : "nein"],
    ["Stimmung", m.emotion ?? ""],
    ["Musik", m.musik ? "ja" : "nein"],
    ["Länge", d.dauerSek ? `${Math.round(d.dauerSek)} Sekunden` : ""],
  ];

  return (
    <div className="space-y-5">
      <div>
        <p className="text-[12px] font-medium text-slate-500">Die ersten drei Sekunden</p>
        {m.hookGesprochen && <p className="mt-1 text-[15px] leading-snug text-slate-900">„{m.hookGesprochen}“</p>}
        {m.hookEingeblendet && m.hookEingeblendet !== m.hookGesprochen && (
          <p className="mt-1 text-[13px] text-slate-700">Im Bild: „{m.hookEingeblendet}“</p>
        )}
        {d.hookBild && <p className="mt-1 text-[13px] text-slate-600">{d.hookBild}</p>}
      </div>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 @md:grid-cols-4">
        {merkmale
          .filter(([, w]) => w)
          .map(([k, w]) => (
            <div key={k} className="min-w-0">
              <dt className="text-[11.5px] text-slate-500">{k}</dt>
              <dd className="mt-0.5 text-[13px] text-slate-900">{w}</dd>
            </div>
          ))}
      </dl>
      {m.cta && <p className="text-[13px] text-slate-700"><span className="text-slate-500">Aufforderung am Ende:</span> „{m.cta}“</p>}

      <div className="border-b border-slate-100">
        {d.transkript.length > 0 && (
          <Aufklapper titel="Transkript" zusatz={`${d.transkript.length} Abschnitte${d.sprache ? `, ${d.sprache.toUpperCase()}` : ""}`}>
            <ol className="space-y-1.5">
              {d.transkript.map((t, i) => (
                <li key={i} className="flex gap-3 text-[13px] leading-relaxed text-slate-800">
                  <Zeitmarke sek={t.von} videoId={videoId} hatVideo={hatVideo} />
                  <span className="min-w-0">{t.text}</span>
                </li>
              ))}
            </ol>
          </Aufklapper>
        )}
        {d.szenen.length > 0 && (
          <Aufklapper titel="Szenen" zusatz={`${d.szenen.length}`}>
            <ol className="space-y-1.5">
              {d.szenen.map((s, i) => (
                <li key={i} className="flex gap-3 text-[13px] leading-relaxed text-slate-800">
                  <Zeitmarke sek={s.von} videoId={videoId} hatVideo={hatVideo} />
                  <span className="min-w-0">{s.beschreibung}</span>
                </li>
              ))}
            </ol>
          </Aufklapper>
        )}
        {m.texteImBild && m.texteImBild.length > 0 && (
          <Aufklapper titel="Texte im Bild" zusatz={`${m.texteImBild.length}`}>
            <ul className="space-y-1 text-[13px] text-slate-800">
              {m.texteImBild.map((t, i) => (
                <li key={i}>„{t}“</li>
              ))}
            </ul>
          </Aufklapper>
        )}
      </div>
      <p className="text-[11.5px] text-slate-400">Erkannt von Gemini aus dem Video selbst. Kann bei schneller Schrift oder Musik Fehler enthalten.</p>
    </div>
  );
}
