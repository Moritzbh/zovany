"use client";

/**
 * KAMPAGNEN-BOARD · Reiter Liste (APP-STRUKTUR-DOKTRIN B2): die Antwort steht über den Reitern (uebersicht.tsx),
 * hier die Aufschlüsselung nach Kampagne, Ad Set, Anzeige, darunter alles Weitere zugeklappt mit einer Zeile Stand:
 * Budget und Ziele, Phasen, Einstellungen, Checkliste, Funnel, Seiten-Funnel (PostHog), Vorbilder, Archiv.
 *
 * Anzeigen öffnen dieselbe Detailansicht wie im Board (mit Zahlen). Bewertungen und Kommentare kommen aus demselben
 * Whiteboard-Zustand, deshalb liegt hier ein schlanker Whiteboard-Kontext ohne Fläche.
 */

import { useCallback, useMemo, useState } from "react";
import type { BoardAnsicht } from "@/types/kampagnen-board";
import { AnzeigeDetail, type DetailEintrag } from "./anzeige-detail";
import { Archiv } from "./archiv";
import { Checkliste } from "./checkliste";
import { Einstellungen } from "./einstellungen";
import { FunnelAbschnitt } from "./funnel";
import { KampagnenBaum } from "./kampagnen-baum";
import { BoardKontext } from "./kontext";
import { Kopfzahlen } from "./kopfzahlen";
import { Phasen } from "./phasen";
import { AnzeigeDialog } from "./plan-dialoge";
import { SeitenFunnelAbschnitt } from "./seiten-funnel/abschnitt";
import type { KampagnenBoard } from "./use-kampagnen-board";
import { Vorbilder } from "./vorbilder";
import { einzelEintraege } from "./whiteboard/eintraege";
import { WbKontext, type WbKontextWert } from "./whiteboard/teile";
import type { WhiteboardZustand } from "./whiteboard/use-whiteboard";

const KEINE_AUSWAHL: ReadonlySet<string> = new Set();
const nichts = () => {};

export function KampagnenBoardView({ board, ansicht, planen, wb }: { board: KampagnenBoard; ansicht: BoardAnsicht; planen: boolean; wb: WhiteboardZustand }) {
  const [detail, setDetail] = useState<{ key: string; liste: string[] } | null>(null);
  const [bearbeiten, setBearbeiten] = useState<{ adsetId: string; anzeigeId: string } | null>(null);

  const kontext = useMemo<WbKontextWert>(
    () => ({
      wb,
      filter: "alle",
      passt: () => true,
      kommentareOeffnen: nichts,
      auswahl: KEINE_AUSWAHL,
      auswahlUmschalten: nichts,
      auswahlSetzen: nichts,
      ideePlanen: nichts,
      vorbildUebernehmen: nichts,
      anzeigeBearbeiten: (adsetId, anzeigeId) => setBearbeiten({ adsetId, anzeigeId }),
      anzeigeOeffnen: (key, liste) => setDetail({ key, liste: liste ?? [key] }),
      aufgeklappt: KEINE_AUSWAHL,
      strukturUmschalten: nichts,
      funnelBearbeiten: nichts,
      neuerZettel: null,
      ziehenBewegen: nichts,
      ziehenEnde: nichts,
      groesseSpeichern: nichts,
      neuLaden: () => void board.laden({ still: true }),
    }),
    [wb, board]
  );

  const alle = useMemo(() => new Map(einzelEintraege(ansicht.kampagnen).map((e) => [e.key, { art: "anzeige", e } as DetailEintrag])), [ansicht]);
  const eintraege = useMemo(() => (detail ? detail.liste.map((k) => alle.get(k)).filter((d): d is DetailEintrag => !!d) : []), [detail, alle]);
  // Seiten-Funnel nennt Anzeigen über die Meta-ID, die Detailansicht über den Eintrag
  const jeAdId = useMemo(() => {
    const m = new Map<string, string>();
    for (const d of alle.values()) if (d.art === "anzeige" && d.e.a.meta?.adId && !m.has(d.e.a.meta.adId)) m.set(d.e.a.meta.adId, d.e.key);
    return m;
  }, [alle]);
  const schliessen = useCallback(() => setDetail(null), []);

  return (
    <BoardKontext board={board} ansicht={ansicht} planen={planen}>
      <WbKontext value={kontext}>
        <div className="space-y-10">
          <KampagnenBaum onOeffnen={(key, liste) => setDetail({ key, liste })} />
          {/* Detail auf Anforderung: alles, was nicht zur Frage „was läuft, was ist geplant“ gehört, ist zu und zeigt eine Zeile */}
          <div className="divide-y divide-slate-200 border-y border-slate-200">
            <Kopfzahlen />
            <Phasen />
            <Einstellungen />
            <Checkliste />
            <FunnelAbschnitt
              onAnzeigen={(keys) => {
                const liste = keys.filter((k) => alle.has(k));
                if (liste.length) setDetail({ key: liste[0], liste });
              }}
            />
            <SeitenFunnelAbschnitt
              clientId={ansicht.client.id}
              kunde={ansicht.client.name}
              von={ansicht.zeitraum.von}
              bis={ansicht.zeitraum.bis}
              onAnzeige={(adId) => {
                const key = jeAdId.get(adId);
                if (key) setDetail({ key, liste: [key] });
                return !!key;
              }}
            />
            <Vorbilder />
            <Archiv />
          </div>
        </div>
        <AnzeigeDetail
          eintraege={eintraege}
          aktiv={detail?.key ?? null}
          onAktiv={(key) => setDetail((d) => (d ? { ...d, key } : d))}
          onSchliessen={schliessen}
          zahlen
          onBearbeiten={(adsetId, anzeigeId) => {
            setDetail(null);
            setBearbeiten({ adsetId, anzeigeId });
          }}
        />
        {bearbeiten && <AnzeigeDialog adsetId={bearbeiten.adsetId} anzeigeId={bearbeiten.anzeigeId} onSchliessen={() => setBearbeiten(null)} />}
      </WbKontext>
    </BoardKontext>
  );
}
