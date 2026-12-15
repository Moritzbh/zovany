"use client";

/** Status aller Verbindungen einer Brand (Meta, Shopify, Venon, Sellerboard, Klaviyo, PostHog, Slack), parallel geladen. */

import { useCallback, useEffect, useState } from "react";
import type { KlaviyoStatus, MetaStatus, PosthogStatus, SellerboardStatus, ShopifyStatus, SlackStatus, VenonStatus } from "./typen";

export interface Verbindungen {
  meta: MetaStatus | null;
  shopify: ShopifyStatus | null;
  venon: VenonStatus | null;
  sellerboard: SellerboardStatus | null;
  klaviyo: KlaviyoStatus | null;
  posthog: PosthogStatus | null;
  slack: SlackStatus | null;
}

const LEER: Verbindungen = { meta: null, shopify: null, venon: null, sellerboard: null, klaviyo: null, posthog: null, slack: null };

async function hole<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url);
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

/** `mitPosthog`: auch die PostHog-Verbindung laden (nur die Brand-Einstellungen brauchen sie, der Tagesreport nicht). */
export function useVerbindungen(clientId: string | null, { mitPosthog = false }: { mitPosthog?: boolean } = {}) {
  const [daten, setDaten] = useState<Verbindungen>(LEER);
  const [geladen, setGeladen] = useState(false);

  const neuLaden = useCallback(async () => {
    if (!clientId) return;
    const basis = `/api/clients/${clientId}`;
    const [meta, shopify, venon, sellerboard, klaviyo, posthog, slack] = await Promise.all([
      hole<MetaStatus>(`${basis}/meta`),
      hole<ShopifyStatus>(`${basis}/shopify`),
      hole<VenonStatus>(`${basis}/venon`),
      hole<SellerboardStatus>(`${basis}/sellerboard`),
      hole<KlaviyoStatus>(`${basis}/klaviyo`),
      mitPosthog ? hole<PosthogStatus>(`${basis}/posthog`) : Promise.resolve(null),
      // Slack brauchen nur die Brand-Einstellungen, gleiche Bedingung wie PostHog
      mitPosthog ? hole<SlackStatus>(`${basis}/slack`) : Promise.resolve(null),
    ]);
    setDaten({ meta, shopify, venon, sellerboard, klaviyo, posthog, slack });
    setGeladen(true);
  }, [clientId, mitPosthog]);

  // Beim Brand-Wechsel wird die nutzende Seite per key neu aufgebaut, ein Zurücksetzen ist nicht nötig
  useEffect(() => {
    void neuLaden();
  }, [neuLaden]);

  return { ...daten, geladen, neuLaden };
}
