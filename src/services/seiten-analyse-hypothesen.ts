/**
 * SEITEN-ANALYSE · Hypothesen zu den Befunden (rein, getestet, keine KI).
 *
 * Jede Hypothese hat die Form „Wenn wir X ändern, dann Y, weil Z (Beleg)“ und nennt die Stelle der Seite. Sie wird
 * nur aus den Messwerten des Befunds gebaut: keine erfundene Zahl, kein Versprechen in Prozent, nur die erwartete
 * Richtung. Eine Hypothese sagt, was an der Seite zu ändern und danach zu messen ist, nie, was abzustellen wäre.
 * Ist der Befund nicht belastbar, bleibt das am Befund sichtbar („nur Richtung“); der Satz selbst ändert sich nicht.
 */

import { adresseText } from "@/lib/seiten-identitaet";
import { FUNNEL_SCHRITT_LABEL, type FunnelSchrittId } from "@/types/seiten-funnel";
import { CHECKOUT_SCHRITT_LABEL, type CheckoutSchrittId, type SeitenIdentitaet, type TempoWert } from "@/types/seiten-analyse";

const komma = (x: number, stellen = 1): string => x.toFixed(stellen).replace(".", ",");
const pz = (x: number): string => `${komma(x * 100)} %`;
const GERAET: Record<string, string> = { Mobile: "Handy", Desktop: "Desktop", Tablet: "Tablet" };
const geraetName = (g: string): string => GERAET[g] ?? g;
const sitz = (n: number): string => `${n} ${n === 1 ? "Sitzung" : "Sitzungen"}`;

/** „auf der Produktseite Alpenquell Classic · Ansicht Vorsorge (host/pfad?view=…)“, ohne Seite „im Shop“ */
export function stelle(s: SeitenIdentitaet | null): string {
  if (!s) return "im Shop";
  const mitArtikel = s.art === "startseite" ? "auf der Startseite" : s.art === "warenkorb" ? "im Warenkorb" : s.art === "blog" ? `im Blog ${s.name}` : s.art === "advertorial" ? `im Advertorial ${s.name}` : s.art === "listicle" ? `im Listicle ${s.name}` : `auf der ${s.artLabel === "Sonstige" ? "Seite" : s.artLabel} ${s.name}`;
  return `${mitArtikel} (${adresseText(s)})`;
}

const SCHRITT_AENDERUNG: Record<Exclude<FunnelSchrittId, "besuch">, { x: string; y: string }> = {
  kaufblock: { x: "den Kaufblock (Preis, Varianten, Angebot, Knopf) höher setzen und den Weg dorthin kürzen", y: "mehr Besucher den Kaufblock sehen" },
  kaufbereich: { x: "den Kaufknopf im Kaufblock nach oben holen, über Varianten und Zusatztexte", y: "mehr Besucher den Kaufknopf im Bild haben" },
  kaufknopf: { x: "Angebot und Beschriftung direkt am Kaufknopf schärfen (Preis, Lieferzeit, Garantie in Sichtweite)", y: "mehr Besucher den Kaufknopf klicken" },
  warenkorb: { x: "den Klick auf den Kaufknopf prüfen und den Weg in den Warenkorb ohne Zwischenschritt bauen", y: "mehr Klicks im Warenkorb ankommen" },
  checkout: { x: "im Warenkorb den Weg zur Kasse sichtbarer machen und Ablenkungen herausnehmen", y: "mehr Warenkörbe in den Checkout gehen" },
  kauf: { x: "Versandkosten, Zahlarten und Pflichtfelder im Checkout vereinfachen", y: "mehr begonnene Checkouts mit einem Kauf enden" },
};

export function hypotheseAbbruch(e: { seite: SeitenIdentitaet | null; von: FunnelSchrittId; nach: Exclude<FunnelSchrittId, "besuch">; vorher: number; danach: number }): string {
  const a = SCHRITT_AENDERUNG[e.nach];
  const vonText = e.von === "besuch" ? "Besuch" : FUNNEL_SCHRITT_LABEL[e.von];
  return `Wenn wir ${stelle(e.seite)} ${a.x}, dann sollten ${a.y}, weil hier der größte Verlust liegt: von ${sitz(e.vorher)} mit ${vonText} erreichen ${e.danach} den Schritt ${FUNNEL_SCHRITT_LABEL[e.nach]} (${pz(e.vorher > 0 ? e.danach / e.vorher : 0)}).`;
}

export function hypotheseSignalSeite(e: { seite: SeitenIdentitaet | null; schritt: string; quote: number; vergleich: number; sitzungen: number; sitzungenVergleich: number }): string {
  return `Wenn wir ${stelle(e.seite)} Aufbau und Angebot an die besser laufenden Zielseiten angleichen (erster Bildschirm, Reihenfolge, Kaufblock), dann sollte der Schritt ${e.schritt} in deren Richtung steigen, weil die Seite dort bei ${pz(e.quote)} liegt und die übrigen Zielseiten bei ${pz(e.vergleich)} (${e.sitzungen} gegen ${sitz(e.sitzungenVergleich)}).`;
}

export function hypotheseSignalAnzeige(e: { seite: SeitenIdentitaet | null; anzeige: string; schritt: string; quote: number; vergleich: number; sitzungen: number; sitzungenVergleich: number }): string {
  return `Wenn wir ${stelle(e.seite)} im ersten Bildschirm das Versprechen der Anzeige ${e.anzeige} wörtlich aufgreifen (oder die Anzeige auf eine Seite mit diesem Versprechen führen), dann sollte ihr Traffic beim Schritt ${e.schritt} zum übrigen Traffic aufschließen, weil er bei ${pz(e.quote)} liegt und der übrige Anzeigen-Traffic derselben Seite bei ${pz(e.vergleich)} (${e.sitzungen} gegen ${sitz(e.sitzungenVergleich)}).`;
}

export function hypotheseSegment(e: { seite: SeitenIdentitaet | null; segment: string; wert: string; inApp: boolean; schritt: string; quote: number; vergleich: number; sitzungen: number; sitzungenVergleich: number }): string {
  const x = e.inApp
    ? `die Seite im Browser von ${e.wert} (Instagram oder Facebook auf dem Handy) öffnen und dort Darstellung, Banner und Kaufblock reparieren`
    : e.segment === "Neu oder wieder"
      ? `den Einstieg für ${e.wert === "neu" ? "neue Besucher (wer ist das, was ist das, warum jetzt)" : "wiederkehrende Besucher (Angebot und Kaufblock sofort)"} schreiben`
      : `die Seite für ${e.segment} ${e.wert} prüfen und Darstellung, Ladezeit und Kaufblock dort reparieren`;
  return `Wenn wir ${stelle(e.seite)} ${x}, dann sollte der Schritt ${e.schritt} in diesem Segment zum Rest aufschließen, weil er dort bei ${pz(e.quote)} liegt und bei allen übrigen Sitzungen bei ${pz(e.vergleich)} (${e.sitzungen} gegen ${sitz(e.sitzungenVergleich)}).`;
}

export function hypotheseTempo(e: { seite: SeitenIdentitaet | null; wert: TempoWert; geraet: string; p75: string; schwelle: string; messungen: number }): string {
  const x =
    e.wert === "lcp" || e.wert === "fcp"
      ? "das größte Element im ersten Bildschirm kleiner ausliefern (Bildgröße, modernes Format, Vorrang beim Laden) und blockierende Skripte nach hinten schieben"
      : e.wert === "inp"
        ? "die Skripte entlasten, die auf Klicks reagieren (Apps, Tracking, Galerie)"
        : "Bildern, Bannern und nachgeladenen Blöcken feste Maße geben, damit nichts springt";
  const y = e.wert === "lcp" || e.wert === "fcp" ? "steht der erste Bildschirm früher und weniger Besucher gehen vor dem Lesen" : e.wert === "inp" ? "antwortet die Seite schneller auf Klicks" : "bleibt die Seite beim Laden ruhig und Klicks treffen ihr Ziel";
  return `Wenn wir ${stelle(e.seite)} am ${geraetName(e.geraet)} ${x}, dann ${y}, weil ${e.wert.toUpperCase()} im 75. Perzentil bei ${e.p75} liegt und die Schwelle für schlecht bei ${e.schwelle} (${e.messungen} Messungen).`;
}

export function hypotheseRage(e: { seite: SeitenIdentitaet | null; element: string; abschnitt: string | null; rageKlicks: number; sitzungen: number }): string {
  return `Wenn wir ${stelle(e.seite)} das Element „${e.element}“${e.abschnitt ? ` im Abschnitt ${e.abschnitt}` : ""} so bauen, dass es auf den ersten Klick sichtbar reagiert (oder nicht mehr wie ein Knopf aussieht), dann sollten die Mehrfachklicks dort verschwinden, weil das Element nicht reagiert, wie die Besucher es erwarten: ${e.rageKlicks} Rage-Klicks in ${sitz(e.sitzungen)}.`;
}

export function hypotheseLesetiefe(e: { seite: SeitenIdentitaet | null; halb: number; kaufknopfImBild: number; sitzungen: number }): string {
  return `Wenn wir ${stelle(e.seite)} das Versprechen der Anzeige, den Beweis und das Kurzangebot in die obere Hälfte holen und die Seite davor kürzen, dann sollten mehr Besucher den Kaufknopf im Bild haben, weil nur ${pz(e.halb)} die Hälfte der Seite erreichen und der Kaufknopf in ${pz(e.kaufknopfImBild)} der Besuche im Bild ist (${sitz(e.sitzungen)} mit gemessener Scrolltiefe).`;
}

export function hypotheseKaufknopfTief(e: { seite: SeitenIdentitaet | null; geraet: string; bildschirme: number; anteil: number; sitzungen: number }): string {
  return `Wenn wir ${stelle(e.seite)} den Kaufknopf oder ein Kurzangebot (Preis, Hauptnutzen, Knopf) in den ersten Bildschirm holen, dann sollte der Anteil „Kaufknopf im Bild“ steigen, weil der Knopf am ${geraetName(e.geraet)} ${komma(e.bildschirme)} Bildschirme tief liegt und nur ${pz(e.anteil)} der Besucher so weit kommen (${sitz(e.sitzungen)} mit gemessener Tiefe).`;
}

export function hypotheseGalerie(e: { seite: SeitenIdentitaet | null; median: number; gesamt: number; alleGesehen: number | null; sitzungen: number }): string {
  const m = Math.floor(e.median);
  const ab = Math.min(e.gesamt, m + 1);
  const rest = ab >= e.gesamt ? `Bild ${e.gesamt}` : `Bild ${ab} bis ${e.gesamt}`;
  const vorn = m >= 2 ? `Bild 1 bis ${m}` : "Bild 1";
  const beleg = [sitz(e.sitzungen), e.alleGesehen === null ? null : `alle Bilder sehen ${pz(e.alleGesehen)}`].filter(Boolean).join(", ");
  return `Wenn wir ${stelle(e.seite)} die Kernaussage der Galerie in ${vorn} zeigen oder als Text neben die Galerie schreiben, dann erreicht die Erklärung mehr Besucher vor dem Kaufblock, weil die Hälfte der Besucher höchstens ${m} von ${e.gesamt} Bildern sieht und die Erklärung in ${rest} deshalb kaum jemand erreicht (${beleg}).`;
}

export function hypotheseFaq(e: { seite: SeitenIdentitaet | null; frage: string; sitzungen: number; anteil: number | null; danachQuote: number; seitenQuote: number }): string {
  return `Wenn wir ${stelle(e.seite)} die Antwort auf „${e.frage}“ in den Kaufblock schreiben (kurz, direkt am Kaufknopf), dann sollten mehr Besucher mit dieser Frage den Kaufknopf klicken, weil ${sitz(e.sitzungen)}${e.anteil === null ? "" : ` (${pz(e.anteil)})`} die Frage öffnen und danach nur ${pz(e.danachQuote)} den Kaufknopf klicken, auf der ganzen Seite sind es ${pz(e.seitenQuote)}.`;
}

export function hypotheseAnkunft(e: { seite: SeitenIdentitaet | null; sitzungen: number; linkKlicks: number; quote: number }): string {
  return `Wenn wir ${stelle(e.seite)} den ersten Bildschirm schneller laden und das Einwilligungsbanner so bauen, dass es sofort erscheint und mit einem Klick beantwortet ist, dann sollten mehr bezahlte Klicks als Sitzung ankommen, weil auf ${e.linkKlicks} Link-Klicks aus Meta nur ${sitz(e.sitzungen)} kommen (${komma(e.quote, 2)} je Klick).`;
}

export function hypotheseOhneZustimmung(e: { seite: SeitenIdentitaet | null; sitzungen: number; alle: number; anteil: number }): string {
  return `Wenn wir ${stelle(e.seite)} das Einwilligungsbanner klarer fassen (kurzer Satz, zwei gleich große Knöpfe, kein zweiter Schritt), dann sollten mehr Sitzungen mit Zustimmung gemessen werden, weil ${e.sitzungen} von ${sitz(e.alle)} (${pz(e.anteil)}) abgelehnt haben und für sie Aufnahmen und Kauf-Zuordnung fehlen.`;
}

export function hypotheseImportFehlt(e: { tage: number; gesamt: number }): string {
  return `Wenn wir die fehlenden Tage nachimportieren, dann stehen alle Summen und Quoten auf dem ganzen Zeitraum, weil ${e.tage} von ${e.gesamt} Tagen nicht vollständig importiert sind.`;
}

export function hypotheseCheckout(e: { seite: SeitenIdentitaet | null; von: CheckoutSchrittId; nach: CheckoutSchrittId; vorher: number; danach: number }): string {
  const x =
    e.nach === "checkout_contact_submitted"
      ? "Express-Zahlarten an den Anfang des Checkouts stellen und die Kontaktfelder auf das Nötige kürzen"
      : e.nach === "checkout_address_submitted"
        ? "die Adressfelder kürzen und die Adresssuche einschalten"
        : e.nach === "checkout_shipping_submitted"
          ? "Versandkosten und Lieferzeit schon am Kaufblock nennen, damit im Checkout nichts überrascht"
          : e.nach === "checkout_payment_submitted"
            ? "die Zahlarten der Zielgruppe anbieten und die bevorzugte zuerst zeigen"
            : "den letzten Schritt des Checkouts im Shop durchklicken und Fehler bei der Zahlung beheben";
  const herkunft = e.seite ? `bei Besuchern mit Einstieg ${stelle(e.seite)}` : "im Checkout";
  return `Wenn wir ${herkunft} ${x}, dann sollten mehr Checkouts den Schritt ${CHECKOUT_SCHRITT_LABEL[e.nach]} erreichen, weil von ${e.vorher} Checkouts mit ${CHECKOUT_SCHRITT_LABEL[e.von]} nur ${e.danach} so weit kommen (${pz(e.vorher > 0 ? e.danach / e.vorher : 0)}).`;
}

export function hypotheseAbschnittTief(e: { seite: SeitenIdentitaet | null; art: string; name: string; bildschirme: number; anteil: number; sitzungen: number }): string {
  return `Wenn wir ${stelle(e.seite)} den Abschnitt „${e.name}“ (${e.art}) nach oben holen oder seine Kernaussage in den Kaufblock schreiben, dann erreicht er mehr Besucher vor der Kaufentscheidung, weil er am Handy bei ${komma(e.bildschirme)} Bildschirmen liegt und nur ${pz(e.anteil)} so weit kommen (${sitz(e.sitzungen)} mit gemessener Tiefe).`;
}

export function hypotheseAenderung(e: { seite: SeitenIdentitaet | null; tag: string; was: string; schritt: string | null; vorher: number | null; nachher: number | null; sitzungenVorher: number; sitzungenNachher: number; p: number | null }): string {
  if (e.schritt === null || e.vorher === null || e.nachher === null) {
    return `Wenn wir ${stelle(e.seite)} die Änderung vom ${e.tag} (${e.was}) stehen lassen, bis auf beiden Seiten genug Sitzungen da sind, dann lässt sich ihre Wirkung prüfen, weil bisher ${e.sitzungenVorher} Sitzungen davor und ${e.sitzungenNachher} danach gezählt sind.`;
  }
  const belegt = e.p !== null && e.p < 0.05;
  const zahlen = `er davor bei ${pz(e.vorher)} lag und danach bei ${pz(e.nachher)} liegt (${e.sitzungenVorher} gegen ${sitz(e.sitzungenNachher)}${e.p === null ? "" : `, p ${komma(e.p, 3)}`})`;
  if (!belegt) return `Wenn wir ${stelle(e.seite)} die Änderung vom ${e.tag} (${e.was}) weiter laufen lassen, dann zeigt sich mit mehr Sitzungen, ob sie wirkt, weil der Schritt ${e.schritt} sich bisher nicht belegt unterscheidet: ${zahlen}.`;
  return e.nachher > e.vorher
    ? `Wenn wir ${stelle(e.seite)} die Änderung vom ${e.tag} (${e.was}) beibehalten und denselben Gedanken auf verwandte Seiten übertragen, dann sollte der Schritt ${e.schritt} dort in dieselbe Richtung gehen, weil ${zahlen}.`
    : `Wenn wir ${stelle(e.seite)} die Änderung vom ${e.tag} (${e.was}) zurücknehmen oder nachbessern, dann sollte der Schritt ${e.schritt} wieder steigen, weil ${zahlen}.`;
}
