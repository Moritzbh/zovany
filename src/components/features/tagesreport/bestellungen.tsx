"use client";

/**
 * TAGESREPORT · Detail auf Anforderung: jede Bestellung, die über Meta gezählt wurde, mit Herkunft und DB1,
 * dazu was die Meta-Käufer gekauft haben. Hinweise zur Zuordnung stehen hier, nicht mehr oben.
 */

import { Hinweis, tabelle } from "@/components/app/baukasten";
import { cn } from "@/lib/utils";
import { ZUORDNUNG_LABEL, type Tagesreport } from "@/types/tagesreport";
import { eur, int, pct } from "./format";
import { Zwei } from "./teile";

const JOURNEY_LABEL: Record<string, string> = {
  meta: "Meta", google: "Google Ads", email: "E-Mail", direct: "Direkt", organic: "Suche organisch", andere: "Andere", unbekannt: "Unbekannt",
};

export function journeyLabel(k: string): string {
  return JOURNEY_LABEL[k] ?? k;
}

export function Bestellungen({ r }: { r: Tagesreport }) {
  const fehltBeiMeta = (r.zuordnungView ?? 0) + (r.zuordnungNurShop ?? 0) + (r.zuordnungUtm ?? 0);
  const nVoll = r.nMetaErstattetVoll ?? 0;

  return (
    <>
      <div className="space-y-1.5">
        {fehltBeiMeta > 0 && (
          <Hinweis>
            {fehltBeiMeta} von {r.nMeta} Bestellungen fehlen in Metas Zahl.
            {(r.zuordnungView ?? 0) > 0 && ` ${r.zuordnungView} bucht Meta nur als 1-Day-View (die Kampagne steht auf 7-Day-Click ohne View).`}
            {(r.zuordnungNurShop ?? 0) > 0 && ` Bei ${r.zuordnungNurShop} meldet Meta nichts, die Zuordnung kommt aus der Landing-URL.`}
            {(r.zuordnungUtm ?? 0) > 0 && ` ${r.zuordnungUtm} belegt nur die UTM der Bestellung (meist ohne Cookie-Zustimmung).`}
            {" "}Gezahlt wurde trotzdem, sie zählen in CPA und DB2.
          </Hinweis>
        )}
        {(r.zuordnungMetaOhneVenon ?? 0) > 0 && (
          <Hinweis>
            {r.zuordnungMetaOhneVenon} von {r.nMeta} bestätigt Meta als Klick, Venon ordnet sie keiner Anzeige zu (meist Kauf ohne Consent). Beleg ist der Bestellwert aus Metas Meldung, der zu einer Shop-Bestellung passt.
          </Hinweis>
        )}
        {(r.metaOffen ?? 0) > 0 && (
          <Hinweis ton="warnung">Meta meldet {r.metaOffen} Kauf/Käufe mehr, als sich im Shop belegen lassen. Nicht gezählt.</Hinweis>
        )}
        {r.nMetaLifetime !== r.nMeta && (
          <Hinweis>Ohne Zeitfenster wären es {r.nMetaLifetime} Bestellungen, die Differenz sind Käufer mit einem Meta-Klick älter als 7 Tage.</Hinweis>
        )}
      </div>

      {r.metaListe.length === 0 ? (
        <p className="text-[13px] text-slate-500">Keine Bestellung über Meta an diesem Tag.</p>
      ) : (
        <div className={tabelle.huelle}>
          <table className={cn(tabelle.tabelle, "min-w-[620px]")}>
            <thead>
              <tr className={tabelle.kopf}>
                <th className={tabelle.th}>Bestellung</th>
                <th className={tabelle.th}>Anzeige und Inhalt</th>
                <th className={tabelle.th} title="Ob Meta die Bestellung sich selbst zuschreibt, darunter die Journey">Herkunft</th>
                <th className={tabelle.thZahl}>Brutto</th>
                <th className={tabelle.thZahl}>DB1</th>
              </tr>
            </thead>
            <tbody>
              {r.metaListe.map((o) => {
                const journey =
                  o.shopify
                    ? `${journeyLabel(o.shopify.kanalJourney)}${o.shopify.letzterBesuch?.utmContent ? `, ${o.shopify.letzterBesuch.utmContent}` : ""}`
                    : o.erstkontaktMeta === undefined
                      ? undefined
                      : o.erstkontaktMeta
                        ? "ganze Journey über Meta"
                        : "Erstkontakt anderer Kanal";
                const storno = o.shopify?.storniertAm ? (o.shopify.stornoVorVersand ? "storniert vor Versand" : "storniert nach Versand") : null;
                return (
                  <tr key={o.nr} className={tabelle.zeile}>
                    <td className={cn(tabelle.td, "whitespace-nowrap")}>
                      <Zwei wert={<span className="font-medium text-slate-900">{o.nr}</span>} neben={`${o.zeit} Uhr${o.neu ? ", Neukunde" : ""}`} />
                    </td>
                    <td className={cn(tabelle.td, "break-words")}>
                      <Zwei wert={o.anzeige} neben={o.artikel} nebenKlasse="text-slate-500" />
                    </td>
                    <td className={tabelle.td}>
                      <Zwei wert={o.zuordnung ? ZUORDNUNG_LABEL[o.zuordnung] : "–"} neben={[journey, storno, !storno && o.shopify?.versandstatus ? o.shopify.versandstatus.toLowerCase() : null, !o.shopify && r.shopify ? "nicht in Shopify" : null].filter(Boolean).join(" · ")} />
                    </td>
                    <td className={tabelle.tdZahl}>
                      <Zwei wert={eur(o.brutto)} neben={o.erstattung ? `${o.erstattung === "voll" ? "voll" : "teilweise"} erstattet ${eur(o.erstattet)}` : undefined} nebenKlasse="text-red-600" />
                    </td>
                    <td className={tabelle.tdZahl}>
                      <Zwei wert={eur(o.db1)} neben={(o.ekFehlt?.length ?? 0) > 0 ? "EK fehlt, zu hoch" : undefined} nebenKlasse="text-amber-700" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Hinweis>
        Herkunft sagt, ob Meta die Bestellung sich selbst zuschreibt. Sie wird je Anzeige vergeben, nicht je Bestellung, weil Meta keine Bestellnummern liefert, nur Summen.
        {nVoll > 0 &&
          " DB1 einer voll erstatteten Bestellung: Venon rechnet die Ware als verloren, solange nichts zurückgebucht ist, dazu Versand, Verpackung und Gebühr aus dem Kostenmodell. Konservativ gerechnet."}
      </Hinweis>

      <div>
        <h3 className="mb-2 text-[13px] font-semibold text-slate-900">Was die Meta-Käufer gekauft haben</h3>
        {r.produkte.length === 0 ? (
          <p className="text-[13px] text-slate-500">Keine Produkte zugeordnet.</p>
        ) : (
          <div className={tabelle.huelle}>
            <table className={cn(tabelle.tabelle, "max-w-2xl")}>
              <thead>
                <tr className={tabelle.kopf}>
                  <th className={tabelle.th}>Produkt</th>
                  <th className={tabelle.thZahl}>Menge</th>
                  <th className={tabelle.thZahl}>Umsatz</th>
                </tr>
              </thead>
              <tbody>
                {r.produkte.map((pr, i) => (
                  <tr key={i} className={tabelle.zeile}>
                    <td className={tabelle.td}><Zwei wert={pr.name} neben={pr.variante || undefined} /></td>
                    <td className={tabelle.tdZahl}>{int(pr.menge)}</td>
                    <td className={tabelle.tdZahl}>{eur(pr.umsatz)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

/** Eine Zeile Zusammenfassung für den Kopf des aufklappbaren Abschnitts. */
export function bestellungenText(r: Tagesreport): string {
  return `${r.nMeta} ${r.nMeta === 1 ? "Bestellung" : "Bestellungen"}, ${eur(r.metaBestellwert ?? r.metaUmsatz)} Bestellwert, ${r.metaNeu} Neukunden (${pct(r.metaNeuAnteil)}). Das sind ${pct(r.metaAnteilOrders)} der echten Shop-Bestellungen.`;
}
