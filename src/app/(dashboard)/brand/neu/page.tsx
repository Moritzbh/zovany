"use client";

/**
 * NEUE BRAND: Name, optional Website. Danach wird sie zur aktiven Brand und es geht in die Einstellungen,
 * wo Meta und Shopify verbunden werden (/brand?start=1).
 */

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SeitenKopf } from "@/components/layout/seiten-kopf";

export default function NeueBrandPage() {
  const [name, setName] = useState("");
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);

  async function anlegen(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return toast.error("Name fehlt");
    setBusy(true);
    try {
      const res = await fetch("/api/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), website: website.trim() || undefined, businessType: "ecommerce" }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "Anlegen fehlgeschlagen");
      const id: string | undefined = d.id ?? d.client?.id;
      if (!id) throw new Error("Antwort ohne Brand-ID");
      const aktiv = await fetch("/api/aktive-brand", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brandId: id }),
      });
      if (!aktiv.ok) throw new Error("Brand angelegt, aber nicht aktiviert. Wähle sie oben im Brand-Switcher.");
      toast.success(`${name.trim()} angelegt`);
      // Voller Seitenaufruf: das Layout muss die neue Brand und das neue Cookie lesen (router.refresh + push verwirft den Refresh)
      window.location.assign("/brand?start=1");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Anlegen fehlgeschlagen");
      setBusy(false);
    }
  }

  return (
    <div>
      <SeitenKopf
        titel="Brand hinzufügen"
        text="Name genügt. Verbunden wird im nächsten Schritt, danach holt sich Zovany Anzeigen, Produkte und Bestellungen selbst."
      />

      <form onSubmit={anlegen} className="max-w-xl space-y-5">
        <div className="space-y-1.5">
          <Label htmlFor="neu-name">Name der Brand</Label>
          <Input id="neu-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Alpenquell" autoFocus />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="neu-website">Website (optional)</Label>
          <Input id="neu-website" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://" />
          <p className="text-[12px] text-slate-400">Nur als Adresse gespeichert. Produkte und Preise kommen aus Shopify.</p>
        </div>
        <Button type="submit" disabled={busy || !name.trim()}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Anlegen und verbinden
        </Button>
      </form>

      <div className="mt-10 max-w-xl border-t border-slate-100 pt-6">
        <h2 className="text-[14px] font-semibold text-slate-900">Danach</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-[13px] text-slate-600">
          <li>Meta verbinden und das Werbekonto wählen. Anzeigen mit Texten, Bildern, Videos und Tageszahlen kommen von selbst.</li>
          <li>Shopify verbinden. Produkte, Einkaufspreise und Bestellungen kommen direkt aus dem Shop.</li>
          <li>Markenprofil ableiten, sobald die ersten Daten da sind. Ab dann gibt es jeden Morgen den Morgenbrief.</li>
        </ol>
      </div>
    </div>
  );
}
