"use client";

import { HistorieAnsicht } from "@/components/features/historie/historie-ansicht";
import { KeineBrand } from "@/components/layout/keine-brand";
import { useAktiveBrand } from "@/components/layout/brand-provider";

export default function HistoriePage() {
  const { brand } = useAktiveBrand();
  if (!brand) return <KeineBrand titel="Historie" />;
  return <HistorieAnsicht key={brand.id} brandId={brand.id} brandName={brand.name} />;
}
