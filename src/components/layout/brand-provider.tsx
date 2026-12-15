"use client";

/**
 * Aktive Brand im Browser. Anfangswert und Liste kommen vom Server (Layout), Wechsel über
 * POST /api/aktive-brand (setzt das Cookie) und router.refresh().
 *
 * Seiten lesen die Brand nur über `useAktiveBrand()`; ein Kunden-Dropdown auf der Seite gibt es nicht mehr.
 * Übergang: ein altes `?client=<id>` in der URL wird einmal übernommen und aus der URL entfernt.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { BrandKurz } from "@/lib/aktive-brand";

interface BrandKontext {
  brand: BrandKurz | null;
  brands: BrandKurz[];
  wechselt: boolean;
  setBrand: (id: string) => Promise<void>;
  /** Grund, warum gerade nicht gewechselt werden darf (z. B. ungespeicherter Plan), sonst null */
  gesperrt: string | null;
  setGesperrt: (grund: string | null) => void;
}

const Ctx = createContext<BrandKontext | null>(null);

type Hoerer = (id: string | null, name: string) => void;
const hoerer = new Set<Hoerer>();
/** Für ältere Komponenten, die auf einen Wechsel reagieren (früher der Emitter im Header). */
export function onBrandChange(fn: Hoerer) {
  hoerer.add(fn);
  return () => {
    hoerer.delete(fn);
  };
}

export function BrandProvider({
  brands,
  anfang,
  children,
}: {
  brands: BrandKurz[];
  anfang: BrandKurz | null;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [brandId, setBrandId] = useState<string | null>(anfang?.id ?? null);
  const [wechselt, setWechselt] = useState(false);
  const [gesperrt, setGesperrt] = useState<string | null>(null);

  // Server kann nach einem Refresh eine andere Brand liefern (z. B. gelöscht)
  useEffect(() => {
    setBrandId(anfang?.id ?? null);
  }, [anfang?.id]);

  const setBrand = useCallback(
    async (id: string) => {
      if (id === brandId || gesperrt) return;
      setWechselt(true);
      try {
        const res = await fetch("/api/aktive-brand", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ brandId: id }),
        });
        if (!res.ok) return;
        setBrandId(id);
        const b = brands.find((x) => x.id === id);
        hoerer.forEach((fn) => fn(id, b?.name ?? ""));
        router.refresh();
      } finally {
        setWechselt(false);
      }
    },
    [brandId, brands, router, gesperrt]
  );

  // Übergang für alte Links mit ?client=
  useEffect(() => {
    const alt = params.get("client");
    if (!alt || !brands.some((b) => b.id === alt)) return;
    const rest = new URLSearchParams(params.toString());
    rest.delete("client");
    const q = rest.toString();
    // Erst die URL bereinigen, dann wechseln: ein Refresh nach der Navigation wird eingereiht, einer davor verworfen
    router.replace(`${pathname}${q ? `?${q}` : ""}${window.location.hash}`);
    void setBrand(alt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const wert = useMemo<BrandKontext>(
    () => ({ brand: brands.find((b) => b.id === brandId) ?? null, brands, wechselt, setBrand, gesperrt, setGesperrt }),
    [brands, brandId, wechselt, setBrand, gesperrt]
  );
  return <Ctx.Provider value={wert}>{children}</Ctx.Provider>;
}

/** Wie useAktiveBrand, aber ohne Fehler außerhalb des Providers (für gemeinsame Teile wie den Seitenkopf) */
export function useAktiveBrandOptional(): BrandKontext | null {
  return useContext(Ctx);
}

export function useAktiveBrand(): BrandKontext {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAktiveBrand außerhalb von BrandProvider");
  return c;
}
