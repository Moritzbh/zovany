// Zovany · campaign aggregation extracted from profitabilitaet-service and tagesreport
const div = (a, b) => (b > 0 ? a / b : null);
const n = (x) => {
    const v = typeof x === "number" ? x : parseFloat(String(x ?? 0));
    return Number.isFinite(v) ? v : 0;
};
const DB2_MARGE_GRENZEN = { skalieren: 0.2, halten: 0.1, beobachten: 0 };
function ampelGewinn(marge, orders, spend) {
    if (spend <= 0)
        return "ohne_spend";
    if (orders === 0)
        return "kein_kauf";
    if (marge === null || marge === undefined)
        return "ueber_break_even";
    if (marge >= DB2_MARGE_GRENZEN.skalieren)
        return "skalieren";
    if (marge >= DB2_MARGE_GRENZEN.halten)
        return "halten";
    if (marge >= DB2_MARGE_GRENZEN.beobachten)
        return "beobachten";
    return "ueber_break_even";
}
const leereEbene = () => ({
    spend: 0, conversions: 0, bestellwert: 0, erstattetBetrag: 0, netto: 0, db1: 0, tage: new Set(),
    impressions: 0, linkClicks: 0, lpv: 0, viewContent: 0, atc: 0, ic: 0, video3s: 0, thruplays: 0, videoImpressions: 0,
});
const conversionsDerAnzeige = (a) => n(a.conversions ?? a.venonBestellungen);
function aufaddieren(s, a, tag) {
    s.spend += n(a.spend);
    s.conversions += conversionsDerAnzeige(a);
    s.bestellwert += n(a.bestellwert);
    s.erstattetBetrag += n(a.erstattetBetrag);
    s.netto += n(a.netto);
    s.db1 += n(a.db1);
    if (n(a.spend) > 0)
        s.tage.add(tag);
    s.impressions += n(a.impressions);
    s.linkClicks += n(a.linkClicks);
    s.lpv += n(a.lpv);
    s.viewContent += n(a.viewContent);
    s.atc += n(a.atc);
    s.ic += n(a.ic);
    s.video3s += n(a.video3s);
    s.thruplays += n(a.thruplays);
    if (n(a.video3s) > 0 || n(a.thruplays) > 0)
        s.videoImpressions += n(a.impressions);
}
function diagnoseAus(s) {
    return {
        impressions: s.impressions,
        linkClicks: s.linkClicks,
        lpv: s.lpv,
        viewContent: s.viewContent,
        atc: s.atc,
        ic: s.ic,
        ctr: div(s.linkClicks, s.impressions),
        cpm: s.impressions > 0 ? (s.spend / s.impressions) * 1000 : null,
        cpc: div(s.spend, s.linkClicks),
        lpvRate: div(s.lpv, s.linkClicks),
        atcRate: div(s.atc, s.lpv),
        cpAtc: div(s.spend, s.atc),
        hookRate: div(s.video3s, s.videoImpressions),
        holdRate: div(s.thruplays, s.video3s),
    };
}
function ebeneAus(s, kopf, spendGesamt, kinder = []) {
    const db2 = s.db1 - s.spend;
    const db2Marge = s.netto > 0 ? div(db2, s.netto) : null;
    const umsatz = s.bestellwert - s.erstattetBetrag;
    return {
        ...kopf,
        spend: s.spend,
        anteilSpend: div(s.spend, spendGesamt),
        conversions: s.conversions,
        bestellwert: s.bestellwert,
        erstattetBetrag: s.erstattetBetrag,
        umsatz,
        netto: s.netto,
        db1: s.db1,
        db2,
        db2Marge,
        cpa: s.spend > 0 ? div(s.spend, s.conversions) : null,
        roasEcht: div(umsatz, s.spend),
        ampel: ampelGewinn(db2Marge, s.conversions, s.spend),
        tage: s.tage.size,
        kinder,
        ...(kopf.ebene === "rest" ? {} : { diagnose: diagnoseAus(s) }),
    };
}
const ohneSpend = (e) => Number(e.spend < 0.5);
const nachDb2 = (a, b) => ohneSpend(a) - ohneSpend(b) || b.db2 - a.db2 || b.spend - a.spend;
function baumAusReports(reports, spendGesamt, nimmt) {
    const kampagnen = new Map();
    for (const r of reports) {
        for (const a of r.ads ?? []) {
            if (nimmt && !nimmt(a))
                continue;
            const k = kampagnen.get(a.kampagne) ?? { s: leereEbene(), adsets: new Map() };
            const g = k.adsets.get(a.adset) ?? { s: leereEbene(), ads: new Map() };
            const schluessel = a.adId || a.anzeige;
            const x = g.ads.get(schluessel) ?? { s: leereEbene(), name: a.anzeige, adId: a.adId || null };
            aufaddieren(k.s, a, r.tag);
            aufaddieren(g.s, a, r.tag);
            aufaddieren(x.s, a, r.tag);
            g.ads.set(schluessel, x);
            k.adsets.set(a.adset, g);
            kampagnen.set(a.kampagne, k);
        }
    }
    const sp = spendGesamt ?? [...kampagnen.values()].reduce((acc, k) => acc + k.s.spend, 0);
    return [...kampagnen.entries()]
        .map(([kName, k]) => ebeneAus(k.s, { ebene: "kampagne", name: kName, kampagne: kName, adset: null }, sp, [...k.adsets.entries()]
        .map(([gName, g]) => ebeneAus(g.s, { ebene: "adset", name: gName, kampagne: kName, adset: gName }, sp, [...g.ads.values()]
        .map((x) => ebeneAus(x.s, { ebene: "anzeige", name: x.name, kampagne: kName, adset: gName, adId: x.adId }, sp))
        .sort(nachDb2)))
        .sort(nachDb2)))
        .sort(nachDb2);
}

if(typeof module!=="undefined") module.exports={baumAusReports};
