"use client";

/**
 * NEUER KUNDE · schlank (E-Com-Motor, seit 24.09.2026).
 * Ein Kunde ist eine Brand. Anlegen heißt: Name, optional Website. Danach in den Einstellungen Meta und Shopify
 * verbinden, der Rest (Anzeigen, Produkte, Markenprofil) zieht sich Zovany selbst.
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function NewClientPage() {
  const router = useRouter();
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
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Anlegen fehlgeschlagen");
      const id = d.id ?? d.client?.id;
      if (!id) throw new Error("Antwort ohne Kunden-ID");
      toast.success(`${name.trim()} angelegt. Jetzt Meta und Shopify verbinden.`);
      router.push(`/clients/${id}?tab=settings&start=1`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Anlegen fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="animate-app-fade-in max-w-2xl">
      <h1 className="text-[26px] font-bold tracking-tight text-slate-900">Neuer Kunde</h1>
      <p className="mt-1.5 mb-8 text-[14px] text-slate-500">Ein Kunde ist eine Brand mit Shop und Werbekonto. Hier nur der Name, verbunden wird im nächsten Schritt.</p>

      <form onSubmit={anlegen} className="space-y-6 rounded-2xl border border-slate-100 bg-white p-6">
        <div className="space-y-2">
          <Label htmlFor="name">Name der Brand</Label>
          <Input id="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Alpenquell" className="h-11 rounded-xl" autoFocus />
        </div>
        <div className="space-y-2">
          <Label htmlFor="website">Website (optional)</Label>
          <Input id="website" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://" className="h-11 rounded-xl" />
          <p className="text-xs text-slate-400">Wird nur als Adresse gespeichert. Produkte, Preise und Anzeigen kommen aus Shopify und Meta.</p>
        </div>

        <div className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
          <div className="font-medium text-slate-800">So geht es weiter</div>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>Meta-Werbekonto verbinden. Zovany zieht alle Anzeigen mit Texten, Bildern, Videos und Tageszahlen.</li>
            <li>Shopify verbinden. Zovany zieht Produkte, Varianten, Einkaufspreise, Kollektionen und Bestellungen.</li>
            <li>Markenprofil ableiten lassen. Ab dann läuft jeden Morgen der Morgenbrief mit Vorschlägen.</li>
          </ol>
        </div>

        <div className="flex justify-end">
          <Button type="submit" disabled={busy || !name.trim()} className="h-11 rounded-xl gap-2">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Anlegen und verbinden <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </form>
    </div>
  );
}
