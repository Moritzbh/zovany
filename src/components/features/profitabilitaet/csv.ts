/** CSV-Exporte der Profitabilität: je Tag (mit Wochen und Zeitraum) und der Kampagnenbaum als flache Liste. */

import type { Profitabilitaet, ProfitEbene, ProfitSumme, ProfitTag } from "@/types/profitabilitaet";

/**
 * Zahl mit Komma, Text in Anführungszeichen. Text, der mit = + - @ Tab oder Zeilenumbruch beginnt, bekommt ein ' davor,
 * sonst führt Excel ihn als Formel aus. Kampagnen- und Anzeigennamen kommen aus dem Werbekonto (CSV-Formel-Injection).
 */
const csvZelle = (v: string | number) => {
  if (typeof v === "number") return String(Math.round(v * 10000) / 10000).replace(".", ",");
  const text = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return `"${text.replace(/"/g, '""')}"`;
};

function csvHerunterladen(zeilen: string[], datei: string) {
  const blob = new Blob(["﻿" + zeilen.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = datei;
  a.click();
  URL.revokeObjectURL(url);
}

/** Kampagnenbaum als flache Liste: je Zeile Ebene, Kampagne, Anzeigengruppe, Anzeige, am Ende die Bilanz als Summe. */
export function csvKampagnen(data: Profitabilitaet) {
  const kopf = ["ebene", "kampagne", "anzeigengruppe", "anzeige", "tage", "spend", "anteil_spend", "conversions", "cpa", "bestellwert", "erstattet", "umsatz_nach_erstattung", "netto", "db1", "db2", "db2_marge", "roas_echt", "ampel"];
  const zeilen: string[] = [kopf.join(";")];
  const zeile = (e: ProfitEbene) =>
    [
      e.ebene,
      e.ebene === "rest" ? e.name : e.kampagne,
      e.adset ?? "",
      e.ebene === "anzeige" ? e.name : "",
      e.tage,
      e.spend,
      e.anteilSpend ?? "",
      e.conversions,
      e.cpa ?? "",
      e.bestellwert,
      e.erstattetBetrag,
      e.umsatz,
      e.netto,
      e.db1,
      e.db2,
      e.db2Marge ?? "",
      e.roasEcht ?? "",
      e.ampel,
    ]
      .map(csvZelle)
      .join(";");
  const lauf = (e: ProfitEbene) => {
    zeilen.push(zeile(e));
    e.kinder.forEach(lauf);
  };
  data.baum.forEach(lauf);
  const s = data.summe;
  zeilen.push(
    ["summe", `Σ ${data.von} bis ${data.bis}`, "", "", s.tageMitReport, s.spend, s.spend > 0 ? 1 : "", s.nMeta, s.cpa ?? "", s.metaBestellwert, s.metaErstattetBetrag, s.metaUmsatz, s.metaNetto, s.metaDb1, s.db2Meta, s.db2Marge ?? "", s.roasEcht ?? "", s.ampel]
      .map(csvZelle)
      .join(";")
  );
  csvHerunterladen(zeilen, `kampagnen_${data.von}_${data.bis}.csv`);
}

export function csvTage(data: Profitabilitaet) {
  const felder: Array<[string, (t: ProfitTag | ProfitSumme) => string | number]> = [
    ["spend", (t) => t.spend],
    ["conversions", (t) => t.nMeta],
    ["nur_meta_belegt", (t) => t.nMetaNurMeta],
    ["cpa", (t) => t.cpa ?? ""],
    ["bestellwert", (t) => t.metaBestellwert],
    ["erstattet", (t) => t.metaErstattetBetrag],
    ["umsatz_nach_erstattung", (t) => t.metaUmsatz],
    ["netto", (t) => t.metaNetto],
    ["cogs", (t) => t.metaCogs],
    ["versand_verpackung_gebuehr", (t) => t.metaBetriebskosten],
    ["db1", (t) => t.metaDb1],
    ["db2", (t) => t.db2Meta],
    ["db2_marge", (t) => t.db2Marge ?? ""],
    ["roas_echt", (t) => t.roasEcht ?? ""],
    ["ampel", (t) => t.ampel],
    ["shop_bestellungen_echt", (t) => t.shopOrdersEcht],
    ["shop_umsatz_echt", (t) => t.shopUmsatzEcht],
    ["shop_db2", (t) => t.shopDb2],
  ];
  const zeilen: string[] = [["tag", "stand", ...felder.map((f) => f[0])].join(";")];
  for (const t of data.tage) {
    if (t.fehlt) {
      zeilen.push([t.tag, "kein Report"].join(";"));
      continue;
    }
    zeilen.push([t.tag, t.gezogen ?? "", ...felder.map((f) => csvZelle(f[1](t)))].join(";"));
  }
  for (const w of data.wochen) zeilen.push([`Σ ${w.kw}`, "", ...felder.map((f) => csvZelle(f[1](w)))].join(";"));
  zeilen.push([`Σ ${data.von} bis ${data.bis}`, "", ...felder.map((f) => csvZelle(f[1](data.summe)))].join(";"));
  csvHerunterladen(zeilen, `profitabilitaet_${data.von}_${data.bis}.csv`);
}
