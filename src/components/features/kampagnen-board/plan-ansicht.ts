/**
 * KAMPAGNEN-BOARD · Plan in die Ansicht spiegeln (nur Seite).
 *
 * Nach jeder Änderung zeigt die Seite sofort den neuen Plan, bevor der Server die Ansicht neu rechnet.
 * Dafür wird das Plan-Dokument über die letzte Server-Ansicht gelegt: Live-Werte (Meta, Zahlen, Abgleich,
 * Einstellungs-Prüfung) bleiben, alles aus dem Plan (Namen, Reihenfolge, Texte) kommt aus dem Dokument.
 * Der nächste GET ersetzt das Ergebnis durch die echte Rechnung des Servers.
 */

import type {
  AdSetAnsicht,
  AnzeigeAnsicht,
  BoardAnsicht,
  BoardStatus,
  EinstellungAnsicht,
  FunnelAnsicht,
  KampagneAnsicht,
  PlanAnzeige,
  PlanDokument,
  PlanStatus,
  Vorbild,
} from "@/types/kampagnen-board";

const KONTO_STATUS: BoardStatus[] = ["live", "pausiert", "archiviert"];

/** Was das Konto sagt, schlägt den Plan-Status. Solange nichts im Konto ist, gilt der Plan. */
function status(plan: PlanStatus, alt: BoardStatus | undefined): BoardStatus {
  return alt && KONTO_STATUS.includes(alt) ? alt : plan;
}

function nachPlanId<T extends { planId: string | null }>(liste: T[] | undefined): Map<string, T> {
  const m = new Map<string, T>();
  for (const x of liste ?? []) if (x.planId) m.set(x.planId, x);
  return m;
}

function vorbildKurz(vorbilder: Vorbild[], id: string | null | undefined): AnzeigeAnsicht["vorbild"] {
  if (!id) return null;
  const v = vorbilder.find((x) => x.id === id);
  return v ? { id: v.id, url: v.url, seite: v.seite } : null;
}

function anzeigeAusPlan(pa: PlanAnzeige, alt: AnzeigeAnsicht | undefined, vorbilder: Vorbild[]): AnzeigeAnsicht {
  // Ohne Hook im Plan bleibt der vom Server aus dem Text abgeleitete Hook stehen, bis der Server neu rechnet
  const abgeleitet = !pa.hook && !!alt?.hookAusText;
  return {
    key: alt?.key ?? `plan:${pa.id}`,
    planId: pa.id,
    kennung: pa.kennung || null,
    name: pa.name,
    status: status(pa.status, alt?.status),
    abgleich: alt?.abgleich ?? null,
    bildUrl: pa.bildUrl ?? (pa.bildId ? alt?.bildUrl ?? null : null),
    videoUrl: alt?.videoUrl ?? null,
    creativeKey: alt?.creativeKey ?? null,
    winkel: pa.winkel || null,
    hook: pa.hook || (abgeleitet ? alt?.hook ?? null : null),
    hookAusText: abgeleitet,
    headline: pa.headline || null,
    primaryText: pa.primaryText || null,
    beschreibung: pa.beschreibung || null,
    cta: pa.cta || null,
    zielseite: pa.zielseite ?? null,
    utm: pa.utmContent || pa.kennung || null,
    vorbild: vorbildKurz(vorbilder, pa.vorbildId),
    meta: alt?.meta ?? null,
    zahlen: alt?.zahlen ?? null,
  };
}

/** Bild-URLs zu hochgeladenen Bildern (bildId), damit neue Funnel-Bilder sofort zu sehen sind, bevor der Server neu rechnet */
const bildUrls = new Map<string, string>();
export function bildUrlMerken(bildId: string, url: string): void {
  bildUrls.set(bildId, url);
}

/**
 * Folgeschritte aus `plan.funnels` in die Funnels der Ansicht legen. Die Funnels selbst (Zielseiten, Anzeigen,
 * Screenshots) rechnet der Server; hier ändern sich nur Name und Schritte. Bild je Schritt: eigenes Bild über seine
 * bildId, sonst der bisherige automatische Screenshot, solange die URL gleich bleibt.
 */
function funnelsAusPlan(a: BoardAnsicht, doc: PlanDokument): FunnelAnsicht[] {
  const alt = a.funnels ?? [];
  const altPlan = a.plan.dokument.funnels ?? [];
  const neuPlan = doc.funnels ?? [];
  const finde = (liste: PlanDokument["funnels"], f: FunnelAnsicht) => liste.find((p) => (f.planId && p.id === f.planId) || p.schluessel === f.schluessel) ?? null;

  const urls = new Map(bildUrls);
  for (const f of alt) {
    const p = finde(altPlan, f);
    if (!p) continue;
    for (const s of f.schritte) {
      const ps = p.schritte.find((x) => x.id === s.id);
      if (ps?.bildId && s.bildUrl && !urls.has(ps.bildId)) urls.set(ps.bildId, s.bildUrl);
    }
  }

  return alt.map((f) => {
    const p = finde(neuPlan, f);
    // Schritte aus dem automatischen Durchlauf bleiben immer stehen, nur die Plan-Schritte ändern sich
    const auto = f.schritte.filter((s) => s.auto);
    const nachDemKauf = /(upsell|post.?purchase|nach dem kauf|danke|thank|bestätigung|confirmation|one.?click)/i;
    if (!p) return f.planId ? { ...f, planId: null, schritte: auto } : f;
    const vorher = new Map(f.schritte.map((s) => [s.id, s]));
    const vorherPlan = new Map((finde(altPlan, f)?.schritte ?? []).map((s) => [s.id, s]));
    return {
      ...f,
      planId: p.id,
      label: p.name?.trim() || f.label,
      schritte: [...auto, ...p.schritte.filter((s) => !f.durchlauf || nachDemKauf.test(s.label) || nachDemKauf.test(s.notiz ?? "")).map((s) => {
        const v = vorher.get(s.id);
        const vp = vorherPlan.get(s.id);
        let bildUrl: string | null = null;
        if (s.bildId) bildUrl = urls.get(s.bildId) ?? null;
        else if (v && !vp?.bildId && (v.url ?? null) === (s.url ?? null)) bildUrl = v.bildUrl;
        return { id: s.id, label: s.label, url: s.url ?? null, bildUrl, notiz: s.notiz ?? null };
      })],
    };
  });
}

export function planInAnsicht(a: BoardAnsicht, doc: PlanDokument): BoardAnsicht {
  const altKampagnen = nachPlanId(a.kampagnen);

  const kampagnen: KampagneAnsicht[] = doc.kampagnen.map((pk) => {
    const alt = altKampagnen.get(pk.id);
    const altSets = nachPlanId(alt?.adsets);
    const adsets: AdSetAnsicht[] = pk.adsets.map((ps) => {
      const altSet = altSets.get(ps.id);
      const altAnzeigen = nachPlanId(altSet?.anzeigen);
      const anzeigen = ps.anzeigen.map((pa) => anzeigeAusPlan(pa, altAnzeigen.get(pa.id), doc.vorbilder));
      const nurKonto = (altSet?.anzeigen ?? []).filter((x) => !x.planId);
      return {
        key: altSet?.key ?? `plan:${ps.id}`,
        planId: ps.id,
        name: ps.name,
        status: status(ps.status, altSet?.status),
        abgleich: altSet?.abgleich ?? null,
        budget: { plan: ps.budget || null, istTag: altSet?.budget.istTag ?? null, istLaufzeit: altSet?.budget.istLaufzeit ?? null },
        stufe: ps.stufe || null,
        zielseite: ps.zielseite ?? null,
        leerText: ps.leerText || null,
        meta: altSet?.meta ?? null,
        abweichungen: altSet?.abweichungen ?? [],
        zahlen: altSet?.zahlen ?? null,
        anzeigen: [...anzeigen, ...nurKonto],
      };
    });
    const nurKontoSets = (alt?.adsets ?? []).filter((s) => !s.planId);
    return {
      key: alt?.key ?? `plan:${pk.id}`,
      planId: pk.id,
      quelle: "plan",
      name: pk.name,
      bucket: pk.bucket,
      strecke: pk.strecke?.trim() || null,
      status: status(pk.status, alt?.status),
      abgleich: alt?.abgleich ?? null,
      budget: { plan: pk.budget || null, istTag: alt?.budget.istTag ?? null, istLaufzeit: alt?.budget.istLaufzeit ?? null, ebene: alt?.budget.ebene ?? null },
      zweck: pk.zweck || null,
      meta: alt?.meta ?? null,
      zahlen: alt?.zahlen ?? null,
      adsets: [...adsets, ...nurKontoSets],
    };
  });

  const altEinst = new Map(a.einstellungen.map((e) => [e.id, e]));
  const einstellungen: EinstellungAnsicht[] = doc.einstellungen.map((e) => {
    const alt = altEinst.get(e.id);
    return alt
      ? { ...alt, schluessel: e.schluessel, label: e.label, text: e.text }
      : { id: e.id, schluessel: e.schluessel, label: e.label, text: e.text, status: "nicht_pruefbar", ist: [] };
  });

  return {
    ...a,
    plan: { ...a.plan, dokument: doc },
    kopf: {
      ...a.kopf,
      tagesbudgetPlan: doc.kopf.tagesbudget,
      zielCpa: doc.kopf.zielCpa,
      zielCpaUpsell: doc.kopf.zielCpaUpsell,
      altCpaPlan: doc.kopf.altCpa,
    },
    phasen: doc.phasen,
    kampagnen: [...kampagnen, ...a.kampagnen.filter((k) => !k.planId)],
    einstellungen,
    checkliste: doc.checkliste,
    vorbilder: doc.vorbilder,
    funnels: funnelsAusPlan(a, doc),
    zaehler: { ...a.zaehler, vorbilder: doc.vorbilder.length },
  };
}

// ─────────────── Hilfen für Änderungen am Dokument ───────────────

export function neueId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Element in einer Liste um eins nach oben (-1) oder unten (+1) schieben, nach ID */
export function verschieben<T extends { id: string }>(liste: T[], id: string, richtung: -1 | 1): void {
  const i = liste.findIndex((x) => x.id === id);
  const j = i + richtung;
  if (i < 0 || j < 0 || j >= liste.length) return;
  [liste[i], liste[j]] = [liste[j], liste[i]];
}

export function entfernen<T extends { id: string }>(liste: T[], id: string): void {
  const i = liste.findIndex((x) => x.id === id);
  if (i >= 0) liste.splice(i, 1);
}

export function findeKampagne(doc: PlanDokument, id: string | null | undefined) {
  return id ? doc.kampagnen.find((k) => k.id === id) ?? null : null;
}

export function findeAdSet(doc: PlanDokument, id: string | null | undefined) {
  if (!id) return null;
  for (const k of doc.kampagnen) {
    const s = k.adsets.find((x) => x.id === id);
    if (s) return { kampagne: k, adset: s };
  }
  return null;
}

export function findeAnzeige(doc: PlanDokument, id: string | null | undefined) {
  if (!id) return null;
  for (const k of doc.kampagnen)
    for (const s of k.adsets) {
      const a = s.anzeigen.find((x) => x.id === id);
      if (a) return { kampagne: k, adset: s, anzeige: a };
    }
  return null;
}

export function alleKennungen(doc: PlanDokument): string[] {
  return doc.kampagnen.flatMap((k) => k.adsets.flatMap((s) => s.anzeigen.map((a) => a.kennung))).filter(Boolean);
}

/**
 * Nächste freie Kennung: häufigstes Präfix im Plan („HE-“) plus höchste Nummer plus eins, zweistellig.
 * Ohne Kennungen im Plan die ersten zwei Buchstaben des Kunden.
 */
export function kennungVorschlagen(doc: PlanDokument, kundenName: string): string {
  const zaehler = new Map<string, { n: number; max: number; breite: number }>();
  for (const k of alleKennungen(doc)) {
    const m = /^([A-Za-z]+)-(\d+)$/.exec(k.trim());
    if (!m) continue;
    const p = m[1].toUpperCase();
    const z = zaehler.get(p) ?? { n: 0, max: 0, breite: 2 };
    z.n += 1;
    z.max = Math.max(z.max, Number(m[2]));
    z.breite = Math.max(z.breite, m[2].length);
    zaehler.set(p, z);
  }
  let bestes: [string, { n: number; max: number; breite: number }] | null = null;
  for (const e of zaehler) if (!bestes || e[1].n > bestes[1].n) bestes = e;
  if (bestes) return `${bestes[0]}-${String(bestes[1].max + 1).padStart(bestes[1].breite, "0")}`;
  const praefix = (kundenName.replace(/[^A-Za-zÄÖÜäöü]/g, "").slice(0, 2) || "AD").toUpperCase().replace(/Ä/g, "A").replace(/Ö/g, "O").replace(/Ü/g, "U");
  return `${praefix}-01`;
}
