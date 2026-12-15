"use client";

/**
 * SEITEN-FUNNEL · Abschnitt „Auf der Seite“ in der Detailansicht einer Anzeige: Funnel der letzten 7 Tage und die
 * Links nach PostHog. Bei ABO-Sammelkarten die Summe der Mitglieder (Mediane lassen sich nicht addieren, sie fehlen dort).
 */

import { useId } from "react";
import { spanne } from "../format";
import { anzahl, anzeigenJeId, ohneZustimmungAnteil, prozent, scrollTiefe, summieren } from "./daten";
import { useSeitenFunnelSiebenTage } from "./brett";
import { FunnelBalken, PosthogLinks, SchwelleVermerk, SignalText } from "./teile";
import type { FunnelZeile } from "@/types/seiten-funnel";

export function AufDerSeite({ adIds, titel }: { adIds: string[]; titel: string }) {
  const hid = useId();
  const f = useSeitenFunnelSiebenTage();
  const d = f.daten;
  const zeitraum = f.zeitraum ? spanne(f.zeitraum.von, f.zeitraum.bis) : null;

  let inhalt: React.ReactNode;
  if (!d) inhalt = <p className="text-sm text-muted-foreground">{f.fehler ? `Nicht geladen: ${f.fehler}` : "Lade …"}</p>;
  else if (!d.verbindung.verbunden) inhalt = <p className="text-sm text-muted-foreground">PostHog ist nicht verbunden. Verbinden im Reiter Liste unter Seiten-Funnel.</p>;
  else {
    const jeId = anzeigenJeId(d);
    const zeilen = adIds.map((id) => jeId.get(id)).filter((z): z is FunnelZeile => !!z);
    const k = summieren(zeilen);
    if (!k || k.sitzungen === 0) inhalt = <p className="text-sm text-muted-foreground">Keine Sitzungen dieser Anzeige in den letzten 7 Tagen.</p>;
    else {
      const zielseite = zeilen[0].zielseite ? d.zielseiten.find((z) => z.key === zeilen[0].zielseite) ?? null : null;
      // Aufnahmen hängen an der Kennung; unterscheiden sie sich in der Sammelkarte, gelten die Links der Zielseite
      const aufnahmen = new Set(zeilen.map((z) => z.links.aufnahmen).filter(Boolean));
      const eigene = zeilen.length === 1 || aufnahmen.size <= 1;
      const links = eigene ? { heatmap: zeilen.find((z) => z.links.heatmap)?.links.heatmap ?? null, aufnahmen: [...aufnahmen][0] ?? null } : zielseite?.links ?? { heatmap: null, aufnahmen: null };
      const ids = new Set(adIds);
      const signale = d.signale.filter((s) => s.ebene === "anzeige" && ids.has(s.key));
      const ohne = ohneZustimmungAnteil(k);
      const werte: [string, string | null][] = [
        ["Sitzungen", anzahl(k.sitzungen)],
        ["Absprung", prozent(k.absprung)],
        ...(k.scrollMedian !== null ? ([["Scrolltiefe, Median", scrollTiefe(k.scrollMedian)]] as [string, string | null][]) : []),
        ["Ohne Zustimmung", prozent(ohne)],
      ];
      inhalt = (
        <div className="space-y-4">
          {zielseite && !zielseite.genug && <SchwelleVermerk schwelle={d.schwelleSitzungenJeTag} was="Die Zielseite" className="text-xs" />}
          <FunnelBalken k={k} dicht />
          <dl className="flex flex-wrap gap-x-6 gap-y-2">
            {werte.map(([l, w]) => (
              <div key={l}>
                <dt className="text-xs text-muted-foreground">{l}</dt>
                <dd className="text-sm font-semibold tabular-nums text-slate-900">{w ?? <span className="font-normal text-muted-foreground">nicht gemessen</span>}</dd>
              </div>
            ))}
          </dl>
          {signale.length > 0 && (
            <div className="space-y-2 rounded-lg border border-orange-600/25 bg-orange-50 px-3 py-2.5">
              {signale.map((s, i) => (
                <SignalText key={i} s={s} />
              ))}
            </div>
          )}
          {(links.heatmap || links.aufnahmen) && (
            <div className="flex flex-wrap items-center gap-x-2 text-sm text-slate-600">
              <span>In PostHog:</span>
              <PosthogLinks links={links} was={eigene ? titel : `der Zielseite von ${titel}`} className="-ml-1.5" />
              {!eigene && <span className="text-xs text-muted-foreground">(Zielseite, die Anzeigen haben verschiedene Kennungen)</span>}
            </div>
          )}
        </div>
      );
    }
  }

  return (
    <section aria-labelledby={hid} className="space-y-3">
      <div>
        <h3 id={hid} className="text-sm font-semibold text-slate-900">
          Auf der Seite
        </h3>
        <p className="text-xs text-muted-foreground">
          Letzte 7 Tage{zeitraum ? `, ${zeitraum}` : ""}
          {adIds.length > 1 ? `, Summe der ${adIds.length} Anzeigen dieses Creatives` : ""}
        </p>
      </div>
      {inhalt}
    </section>
  );
}
