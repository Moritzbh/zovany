/**
 * SHOPIFY ALS QUELLE — Tagesreport ohne Venon (seit 19.09.2026, erster Kunde Klangwerk).
 *
 * Bringt die Shopify-Bestellungen eines Tages in dieselbe Form, die der Rechenkern von Venon erwartet. Der Kern
 * (tagesreport-service.ts) bleibt dadurch unverändert: gleiche Zählregeln, gleiche Invarianten.
 *
 * Was fehlt gegenüber Venon und wie es ersetzt wird:
 *  Attribution   Venon ordnet je Bestellung den letzten bezahlten Klick zu. Ohne Venon gibt es diese Stufe nicht,
 *                die Meta-Zuordnung kommt aus den drei übrigen Stufen: Metas Klick-Meldung (Bestellwert),
 *                Shopify-Journey, UTM der Bestellung.
 *  Wareneinsatz  Einkaufspreis je Position aus Shopify („Kosten pro Artikel“, braucht read_products und
 *                read_inventory). Ohne gepflegten EK greift `wareneinsatzSatz` (Anteil vom Netto) aus den
 *                Einstellungen; steht der auf 0, gilt die Position als „ohne EK“ und der DB1 ist zu hoch.
 *  Steuer        Shopify liefert die Steuer je Bestellung, Netto = Brutto minus Steuer minus Erstattung (netto).
 */
import type { ShopifyOrder } from "@/lib/shopify-api";
import type {
  VenonAd,
  VenonAttributedOrder,
  VenonAttributedProduct,
  VenonChannelRow,
  VenonOrder,
  VenonOrderDetail,
  VenonSummary,
} from "@/lib/venon-api";

const KANAL_NAME: Record<string, string> = {
  meta: "meta-ads",
  google: "google-ads",
  email: "email",
  direct: "direct",
  organic: "organic",
  andere: "other",
  unbekannt: "non_attributed",
};

/** Zeitstempel in der Zone des Kunden als "JJJJ-MM-TT HH:MM:SS", wie Venons attribution/orders */
function lokal(iso: string, zeitzone: string): string {
  try {
    return new Intl.DateTimeFormat("sv-SE", {
      timeZone: zeitzone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso.replace("T", " ").slice(0, 19);
  }
}

export interface ShopifyQuelle {
  orders: VenonOrder[];
  details: Map<string, VenonOrderDetail>;
  summary: VenonSummary;
  channels: { channels: VenonChannelRow[] };
  /** Bestellungen je Kanal laut Shopify-Journey, ohne Meta (das zählt der Kern selbst) */
  kanalOrders: Map<string, VenonAttributedOrder[]>;
  ads: VenonAd[];
  /** Zeitstempel sind schon in der Zone des Kunden, der Kern darf sie nicht noch einmal verschieben */
  zeitLokal: true;
}

export function shopifyAlsQuelle(
  shopifyOrders: ShopifyOrder[],
  opts: { zeitzone: string; wareneinsatzSatz: number; spend: number },
): ShopifyQuelle {
  const orders: VenonOrder[] = [];
  const details = new Map<string, VenonOrderDetail>();
  const kanalOrders = new Map<string, VenonAttributedOrder[]>();
  const kanalSumme = new Map<string, { n: number; umsatz: number; neu: number; neuUmsatz: number }>();

  for (const o of shopifyOrders) {
    const brutto = o.brutto;
    const erstattet = Math.min(o.erstattet, brutto);
    const anteilBleibt = brutto > 0 ? (brutto - erstattet) / brutto : 0;
    const steuer = o.steuer;
    // Netto nach Erstattung: die Steuer kommt anteilig mit der Erstattung zurück
    const netto = Math.max(0, (brutto - steuer) * anteilBleibt);
    const nettoVor = Math.max(0, brutto - steuer);
    const positionen = o.artikel.map((a, i) => {
      const umsatzNetto = brutto > 0 ? (a.einzelpreis * a.menge * nettoVor) / Math.max(brutto, 0.01) : 0;
      const ek = a.ek != null ? a.ek : opts.wareneinsatzSatz > 0 && a.menge > 0 ? (umsatzNetto * opts.wareneinsatzSatz) / a.menge : null;
      return {
        // Positions-ID aus Shopify (numerisch), damit die Upsell-Erkennung über die ID-Lücke auch hier greift (Audit P1-2)
        id: a.id || `${o.id}:${i}`, product_id: "", variant_id: "", title: a.titel, variant_title: a.variante, sku: a.sku, image_url: null,
        quantity: a.menge, sale_price: a.einzelpreis, product_cost: ek, product_profit: ek != null ? a.einzelpreis - ek : null,
      };
    });
    // Storno vor Versand: Ware nicht verloren. Sonst bleibt der Wareneinsatz auch bei Erstattung stehen (konservativ:
    // Shopify sagt nicht verlässlich, ob die Ware zurück ins Lager ging).
    const cogs = o.stornoVorVersand ? 0 : positionen.reduce((a, p) => a + (p.product_cost ?? 0) * p.quantity, 0);
    const cm1 = netto - cogs;
    const refundStatus = erstattet <= 0 ? "none" : erstattet >= brutto - 0.005 ? "full" : "partial";
    const zeit = lokal(o.createdAt, opts.zeitzone);
    const neu = o.neukunde === true;

    orders.push({
      id: o.id, order_number: o.nr, order_timestamp: zeit, total_price: brutto, total_tax: steuer,
      total_refund_amount: erstattet, refund_status: refundStatus, net_revenue: netto, cm1, cm2: cm1, is_first_customer_order: neu,
    });
    details.set(o.id, {
      order: { id: o.id, name: o.nr },
      has_cost_data: positionen.every((p) => p.product_cost != null),
      line_items: positionen,
      summary: {
        gross_revenue: brutto, effective_tax: steuer, net_revenue: netto, total_cogs: cogs, payment_fees: 0, shipping_fees: 0,
        total_refund_amount: erstattet, recovered_cogs: 0, recovered_vat: 0, cm1, cm2: cm1, net_margin: 0, break_even_roas: 0,
      },
    });

    const kanal = KANAL_NAME[o.kanalJourney] ?? "other";
    const ks = kanalSumme.get(kanal) ?? { n: 0, umsatz: 0, neu: 0, neuUmsatz: 0 };
    ks.n += 1;
    ks.umsatz += brutto;
    if (neu) {
      ks.neu += 1;
      ks.neuUmsatz += brutto;
    }
    kanalSumme.set(kanal, ks);
    if (kanal !== "meta-ads") {
      const liste = kanalOrders.get(kanal) ?? [];
      liste.push({ order_id: o.id, order_number: o.nr, order_timestamp: zeit, total_price: brutto, is_first_customer_order: neu });
      kanalOrders.set(kanal, liste);
    }
  }

  // Meta steht immer in der Kanalliste, damit der Kern seine Zählung dort einträgt
  if (!kanalSumme.has("meta-ads")) kanalSumme.set("meta-ads", { n: 0, umsatz: 0, neu: 0, neuUmsatz: 0 });
  const channels: VenonChannelRow[] = [...kanalSumme.entries()].map(([channel, k]) => ({
    channel,
    metrics: {
      ad_spend: channel === "meta-ads" ? opts.spend : 0,
      attributed_orders: k.n, attributed_revenue: k.umsatz, roas: 0, net_profit: 0,
      first_time_customer_orders: k.neu, first_time_customer_revenue: k.neuUmsatz, first_time_customer_roas: 0,
    },
  }));

  const sum = (f: (o: VenonOrder) => number) => orders.reduce((a, o) => a + f(o), 0);
  const cm1 = sum((o) => o.cm1);
  const summary: VenonSummary = {
    orders: orders.length, gross_revenue: sum((o) => o.total_price), refunds: sum((o) => o.total_refund_amount),
    net_revenue: sum((o) => o.net_revenue), tax: sum((o) => o.total_tax), cogs: sum((o) => o.net_revenue - o.cm1),
    payment_fees: 0, shipping_fees: 0, ad_spend: opts.spend, cm1, cm2: cm1, cm3: cm1 - opts.spend,
    roas: 0, mer: 0, poas: 0, aov: 0, new_customers: orders.filter((o) => o.is_first_customer_order).length,
    new_customer_revenue: 0, cac: 0,
  };

  return { orders, details, summary, channels: { channels }, kanalOrders, ads: [], zeitLokal: true };
}

/** Produkte der Meta-Bestellungen aus den Shopify-Positionen (ersetzt Venons attribution/products) */
export function produkteAusShopify(shopifyOrders: ShopifyOrder[], metaNrs: Set<string>): VenonAttributedProduct[] {
  const m = new Map<string, VenonAttributedProduct>();
  for (const o of shopifyOrders) {
    if (!metaNrs.has(o.nr)) continue;
    for (const a of o.artikel) {
      const key = `${a.titel}|${a.variante ?? ""}`;
      const p = m.get(key) ?? { product_id: "", product_name: a.titel, variant_id: "", variant_name: a.variante, sku: a.sku, image_url: null, quantity: 0, revenue: 0 };
      p.quantity += a.menge;
      p.revenue += a.einzelpreis * a.menge;
      m.set(key, p);
    }
  }
  return [...m.values()];
}
