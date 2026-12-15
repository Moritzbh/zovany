"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Package,
  RefreshCw,
  Loader2,
  Search,
  ExternalLink,
  Star,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Layers,
  Tag,
  Clock,
  ImageOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";

type PageType =
  | "PRODUCT"
  | "SERVICE"
  | "PORTFOLIO"
  | "PRICING"
  | "CONTACT"
  | "ABOUT"
  | "FEATURE"
  | "LANDING"
  | "OTHER";

const PAGE_TYPE_LABELS: Record<PageType, string> = {
  PRODUCT: "Produkte",
  SERVICE: "Leistungen",
  PORTFOLIO: "Portfolio / Cases",
  PRICING: "Preise & Pakete",
  CONTACT: "Kontakt & Buchung",
  ABOUT: "Über uns",
  FEATURE: "Features",
  LANDING: "Landing Pages",
  OTHER: "Sonstige",
};

// Reihenfolge der Sektionen (business-relevanz absteigend)
const PAGE_TYPE_ORDER: PageType[] = [
  "PRODUCT",
  "SERVICE",
  "PORTFOLIO",
  "PRICING",
  "FEATURE",
  "CONTACT",
  "ABOUT",
  "LANDING",
  "OTHER",
];

const PAGE_TYPE_COLORS: Record<PageType, string> = {
  PRODUCT: "bg-indigo-50 text-indigo-700",
  SERVICE: "bg-violet-50 text-violet-700",
  PORTFOLIO: "bg-amber-50 text-amber-700",
  PRICING: "bg-emerald-50 text-emerald-700",
  CONTACT: "bg-rose-50 text-rose-700",
  ABOUT: "bg-slate-100 text-slate-700",
  FEATURE: "bg-sky-50 text-sky-700",
  LANDING: "bg-slate-50 text-slate-600",
  OTHER: "bg-slate-50 text-slate-500",
};

interface Product {
  id: string;
  title: string;
  description: string | null;
  price: number | null;
  currency: string;
  imageUrl: string | null;
  storedImageUrl: string | null;
  productUrl: string;
  category: string | null;
  sku: string | null;
  pageType: PageType;
  inStock: boolean;
  isActive: boolean;
  isBestseller: boolean;
  totalAdSpend: number;
  totalRoas: number;
  adCount: number;
  lastSeen: string;
  createdAt: string;
}

interface ProductCatalogData {
  products: Product[];
  total: number;
  active: number;
  lastCrawled: string | null;
}

interface Props {
  clientId: string;
  clientName: string;
  website: string | null;
}

export function ClientProductCatalogTab({ clientId, clientName, website }: Props) {
  const [data, setData] = useState<ProductCatalogData | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "active" | "inactive" | "bestseller">("all");
  const [typeFilter, setTypeFilter] = useState<PageType | "all">("all");

  const fetchProducts = useCallback(async () => {
    try {
      const res = await fetch(`/api/clients/${clientId}/products`);
      if (!res.ok) throw new Error();
      const json = await res.json();
      setData(json);
    } catch {
      toast.error("Produkte konnten nicht geladen werden");
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  async function handleSync() {
    if (!website) {
      toast.error("Keine Website hinterlegt");
      return;
    }
    setSyncing(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/products`, {
        method: "POST",
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error || "Sync fehlgeschlagen");
      }
      const result = await res.json();
      if (result.warning) {
        toast.warning("Keine Produkte gefunden", {
          description: "Der Shop verwendet möglicherweise ein nicht unterstütztes Format. Kontaktiere den Support.",
        });
      } else {
        toast.success("Landing-Page-Katalog aktualisiert", {
          description: `${result.added || 0} neu, ${result.updated || 0} aktualisiert, ${result.deactivated || 0} deaktiviert`,
        });
      }
      await fetchProducts();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Sync fehlgeschlagen");
    } finally {
      setSyncing(false);
    }
  }

  // Filter + Search
  const filtered = data?.products.filter((p) => {
    if (filter === "active" && !p.isActive) return false;
    if (filter === "inactive" && p.isActive) return false;
    if (filter === "bestseller" && !p.isBestseller) return false;
    if (typeFilter !== "all" && p.pageType !== typeFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        p.title.toLowerCase().includes(q) ||
        p.category?.toLowerCase().includes(q) ||
        p.sku?.toLowerCase().includes(q)
      );
    }
    return true;
  }) || [];

  // Get unique categories
  const categories = [...new Set(data?.products.map((p) => p.category).filter(Boolean) as string[])];

  // Zähle Einträge pro pageType (für Filter-Pills)
  const typeCounts = (data?.products || []).reduce<Record<string, number>>((acc, p) => {
    const key = p.pageType || "OTHER";
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
  const availableTypes = PAGE_TYPE_ORDER.filter((t) => (typeCounts[t] || 0) > 0);

  // Gruppiere gefilterte Einträge nach pageType (für Sektions-Anzeige)
  const grouped = filtered.reduce<Record<string, Product[]>>((acc, p) => {
    const key = p.pageType || "OTHER";
    if (!acc[key]) acc[key] = [];
    acc[key].push(p);
    return acc;
  }, {});

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-24 rounded-2xl bg-slate-50 animate-skeleton-pulse" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-64 rounded-xl bg-slate-50 animate-skeleton-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const isEmpty = !data || data.total === 0;

  return (
    <div className="space-y-6">
      {/* Header Stats Card */}
      <div className="rounded-2xl border border-slate-100 bg-gradient-to-r from-slate-50 to-white p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 mb-1">
              <Layers className="h-5 w-5 text-indigo-500" />
              <h2 className="text-[16px] font-bold text-slate-900">Landing-Page-Katalog</h2>
            </div>
            <p className="text-[13px] text-slate-500">
              {isEmpty
                ? "Noch keine Landing Pages synchronisiert."
                : `${data.active} aktive Einträge von ${data.total} gesamt`}
            </p>
            {data?.lastCrawled && (
              <p className="text-[11px] text-slate-400 mt-1 flex items-center gap-1">
                <Clock className="h-3 w-3" />
                Letzter Scan: {new Date(data.lastCrawled).toLocaleDateString("de-DE", {
                  day: "2-digit",
                  month: "2-digit",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
            )}
          </div>
          <Button
            onClick={handleSync}
            disabled={syncing || !website}
            className="rounded-xl h-10 px-5 text-[13px] font-medium bg-indigo-600 hover:bg-indigo-700 text-white transition-colors shrink-0"
          >
            {syncing ? (
              <>
                <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                Wird gescannt...
              </>
            ) : (
              <>
                <RefreshCw className="mr-2 h-3.5 w-3.5" />
                {isEmpty ? "Website scannen" : "Erneut scannen"}
              </>
            )}
          </Button>
        </div>

        {/* Quick Stats */}
        {!isEmpty && (
          <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl bg-white border border-slate-100 px-4 py-3">
              <p className="text-[20px] font-bold text-slate-900">{data.active}</p>
              <p className="text-[11px] text-slate-500">Aktive Einträge</p>
            </div>
            <div className="rounded-xl bg-white border border-slate-100 px-4 py-3">
              <p className="text-[20px] font-bold text-slate-900">{availableTypes.length}</p>
              <p className="text-[11px] text-slate-500">Seiten-Typen</p>
            </div>
            <div className="rounded-xl bg-white border border-slate-100 px-4 py-3">
              <p className="text-[20px] font-bold text-slate-900">
                {data.products.filter((p) => p.isBestseller).length}
              </p>
              <p className="text-[11px] text-slate-500">Bestseller</p>
            </div>
            <div className="rounded-xl bg-white border border-slate-100 px-4 py-3">
              <p className="text-[20px] font-bold text-slate-900">
                {data.products.filter((p) => p.adCount > 0).length}
              </p>
              <p className="text-[11px] text-slate-500">In Ads verwendet</p>
            </div>
          </div>
        )}
      </div>

      {/* Empty State */}
      {isEmpty && (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 p-12 text-center">
          <Package className="h-10 w-10 text-slate-300 mx-auto mb-4" />
          <h3 className="text-[15px] font-semibold text-slate-700 mb-2">
            Noch kein Landing-Page-Katalog
          </h3>
          <p className="text-[13px] text-slate-500 max-w-sm mx-auto mb-6">
            Klicke auf &quot;Website scannen&quot;, um die Website von{" "}
            <span className="font-medium text-slate-700">{clientName}</span> zu crawlen
            und Produkte, Leistungen, Portfolio, Preise und Kontaktseiten automatisch zu importieren.
          </p>
          {!website && (
            <div className="flex items-center justify-center gap-2 text-amber-600 text-[12px]">
              <AlertCircle className="h-3.5 w-3.5" />
              Bitte zuerst eine Website in den Einstellungen hinterlegen
            </div>
          )}
        </div>
      )}

      {/* Search + Filter */}
      {!isEmpty && (
        <>
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              <Input
                placeholder="Eintrag suchen..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 h-10 rounded-xl border-slate-200 text-[13px]"
              />
            </div>
            <div className="flex gap-1.5">
              {(["all", "active", "inactive", "bestseller"] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={`px-3 py-2 rounded-lg text-[12px] font-medium transition-colors ${
                    filter === f
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {f === "all" && "Alle"}
                  {f === "active" && "Aktiv"}
                  {f === "inactive" && "Inaktiv"}
                  {f === "bestseller" && "Bestseller"}
                </button>
              ))}
            </div>
          </div>

          {/* PageType Filter Pills */}
          {availableTypes.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => setTypeFilter("all")}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                  typeFilter === "all"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-50 text-slate-600 hover:bg-slate-100"
                }`}
              >
                Alle Typen ({data.total})
              </button>
              {availableTypes.map((t) => (
                <button
                  key={t}
                  onClick={() => setTypeFilter(typeFilter === t ? "all" : t)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                    typeFilter === t
                      ? "bg-indigo-600 text-white"
                      : `${PAGE_TYPE_COLORS[t]} hover:brightness-95`
                  }`}
                >
                  {PAGE_TYPE_LABELS[t]} ({typeCounts[t]})
                </button>
              ))}
            </div>
          )}

          {/* Category Pills */}
          {categories.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setSearch(search === cat ? "" : cat)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                    search === cat
                      ? "bg-indigo-100 text-indigo-700"
                      : "bg-slate-50 text-slate-500 hover:bg-slate-100"
                  }`}
                >
                  <Tag className="inline h-2.5 w-2.5 mr-1" />
                  {cat}
                </button>
              ))}
            </div>
          )}

          {/* Grouped Sections by pageType */}
          {PAGE_TYPE_ORDER.map((t) => {
            const items = grouped[t];
            if (!items || items.length === 0) return null;
            return (
              <section key={t} className="space-y-3">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${PAGE_TYPE_COLORS[t]}`}
                  >
                    {PAGE_TYPE_LABELS[t]}
                  </span>
                  <span className="text-[11px] text-slate-400">{items.length}</span>
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((product) => (
                    <ProductCard key={product.id} product={product} />
                  ))}
                </div>
              </section>
            );
          })}

          {filtered.length === 0 && (
            <div className="text-center py-8">
              <p className="text-[13px] text-slate-500">Keine Einträge gefunden</p>
            </div>
          )}

          {/* Results count */}
          <p className="text-[11px] text-slate-400 text-center">
            {filtered.length} von {data.total} Einträgen
          </p>
        </>
      )}
    </div>
  );
}

function ProductCard({ product }: { product: Product }) {
  const initialImgSrc = product.storedImageUrl || product.imageUrl;
  // Track image load failures so we can show the "Kein Bild" fallback
  // instead of the browser's broken-image icon when the URL exists but
  // doesn't actually return a renderable image (CORS, 4xx, HTML page, etc).
  const [imgFailed, setImgFailed] = useState(false);
  const imgSrc = imgFailed ? null : initialImgSrc;

  const priceFormatted = product.price
    ? new Intl.NumberFormat("de-DE", { style: "currency", currency: product.currency }).format(product.price)
    : null;

  return (
    <div
      className={`group rounded-xl border bg-white overflow-hidden transition-all hover:shadow-md ${
        product.isActive ? "border-slate-100" : "border-slate-100 opacity-60"
      }`}
    >
      {/* Image */}
      <div className="aspect-square bg-slate-50 relative overflow-hidden">
        {imgSrc ? (
          <img
            src={imgSrc}
            alt={product.title}
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
        ) : (
          <div className="flex flex-col items-center justify-center h-full text-slate-300">
            <ImageOff className="h-8 w-8 mb-1" />
            <span className="text-[11px]">Kein Bild</span>
          </div>
        )}

        {/* Badges */}
        <div className="absolute top-2 left-2 flex flex-col gap-1">
          {product.isBestseller && (
            <Badge className="bg-amber-500 hover:bg-amber-500 text-white text-[10px] px-2 py-0.5 gap-1">
              <Star className="h-2.5 w-2.5" />
              Bestseller
            </Badge>
          )}
          {!product.isActive && (
            <Badge variant="secondary" className="bg-slate-200 text-slate-600 text-[10px] px-2 py-0.5">
              Inaktiv
            </Badge>
          )}
        </div>

        {/* Stock indicator */}
        <div className="absolute top-2 right-2">
          {product.inStock ? (
            <div className="flex items-center gap-1 bg-white/90 backdrop-blur-sm rounded-full px-2 py-0.5">
              <CheckCircle2 className="h-2.5 w-2.5 text-emerald-500" />
              <span className="text-[10px] text-emerald-700">Auf Lager</span>
            </div>
          ) : (
            <div className="flex items-center gap-1 bg-white/90 backdrop-blur-sm rounded-full px-2 py-0.5">
              <XCircle className="h-2.5 w-2.5 text-red-400" />
              <span className="text-[10px] text-red-600">Ausverkauft</span>
            </div>
          )}
        </div>
      </div>

      {/* Content */}
      <div className="p-3.5">
        {product.category && (
          <p className="text-[10px] font-medium text-indigo-500 uppercase tracking-wider mb-1">
            {product.category}
          </p>
        )}
        <h3 className="text-[13px] font-semibold text-slate-900 line-clamp-2 leading-snug">
          {product.title}
        </h3>
        {priceFormatted && (
          <p className="text-[15px] font-bold text-slate-900 mt-1.5">{priceFormatted}</p>
        )}

        {/* Ad Performance */}
        {product.adCount > 0 && (
          <div className="mt-2.5 pt-2.5 border-t border-slate-50 flex items-center gap-3">
            <div>
              <p className="text-[10px] text-slate-400">Ads</p>
              <p className="text-[12px] font-semibold text-slate-700">{product.adCount}</p>
            </div>
            {product.totalRoas > 0 && (
              <div>
                <p className="text-[10px] text-slate-400">ROAS</p>
                <p className="text-[12px] font-semibold text-emerald-600">{product.totalRoas.toFixed(1)}x</p>
              </div>
            )}
          </div>
        )}

        {/* Link */}
        <a
          href={product.productUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2.5 flex items-center gap-1 text-[11px] text-slate-400 hover:text-indigo-500 transition-colors"
        >
          <ExternalLink className="h-3 w-3" />
          Seite öffnen
        </a>
      </div>
    </div>
  );
}
