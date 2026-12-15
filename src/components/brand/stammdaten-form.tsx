"use client";

/**
 * STAMMDATEN und GEFAHRENZONE der aktiven Brand: Name, Website, Logo (PUT /api/clients/[id]) und Löschen.
 * Logik aus den alten Kundeneinstellungen übernommen.
 */

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { BrandKurz } from "@/lib/aktive-brand";

export function StammdatenForm({ brand }: { brand: BrandKurz }) {
  const router = useRouter();
  const [name, setName] = useState(brand.name);
  const [website, setWebsite] = useState(brand.website ?? "");
  const [logoUrl, setLogoUrl] = useState(brand.logoUrl ?? "");
  const [logoNeu, setLogoNeu] = useState(false);
  const [rechte, setRechte] = useState(false);
  const [laedtHoch, setLaedtHoch] = useState(false);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function hochladen(file: File) {
    if (!file.type.startsWith("image/")) return toast.error("Nur Bilddateien erlaubt");
    if (file.size > 5 * 1024 * 1024) return toast.error("Das Logo darf höchstens 5 MB groß sein");
    setLaedtHoch(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setLogoUrl(data.url);
      setLogoNeu(true);
      setRechte(false);
    } catch {
      toast.error("Logo-Upload fehlgeschlagen");
    } finally {
      setLaedtHoch(false);
    }
  }

  async function speichern(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return toast.error("Name fehlt");
    if (logoNeu && !rechte) return toast.error("Bitte die Nutzungsrechte am Logo bestätigen");
    setBusy(true);
    try {
      const body: Record<string, unknown> = { name: name.trim(), website: website.trim() || null, logoUrl: logoUrl || null };
      if (logoNeu) body.logoRightsConfirmed = rechte;
      if (!logoUrl) body.logoRightsConfirmed = false;
      const res = await fetch(`/api/clients/${brand.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error();
      toast.success("Stammdaten gespeichert");
      setLogoNeu(false);
      router.refresh();
    } catch {
      toast.error("Speichern fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={speichern} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="brand-name">Name</Label>
          <Input id="brand-name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="brand-website">Website</Label>
          <Input id="brand-website" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://" />
        </div>
      </div>

      <div className="space-y-2">
        <Label>Logo</Label>
        <input
          ref={input}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void hochladen(f);
            e.target.value = "";
          }}
        />
        <div className="flex flex-wrap items-center gap-3">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt={`Logo von ${name}`} className="h-12 w-12 rounded-lg border border-slate-200 bg-white object-contain" />
          ) : (
            <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-dashed border-slate-300 text-[11px] text-slate-400">kein</div>
          )}
          <Button type="button" variant="outline" size="sm" disabled={laedtHoch} onClick={() => input.current?.click()}>
            {laedtHoch && <Loader2 className="h-3.5 w-3.5 animate-spin" />} {logoUrl ? "Anderes Logo hochladen" : "Logo hochladen"}
          </Button>
          {logoUrl && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setLogoUrl("");
                setLogoNeu(false);
              }}
            >
              <X className="h-3.5 w-3.5" /> Entfernen
            </Button>
          )}
          <span className="text-[12px] text-slate-400">Bild bis 5 MB</span>
        </div>
        {logoNeu && (
          <label className="flex cursor-pointer items-start gap-2 pt-1">
            <input type="checkbox" checked={rechte} onChange={(e) => setRechte(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-slate-300" />
            <span className="text-[12px] leading-relaxed text-slate-600">
              Ich bestätige, dass ich die nötigen Nutzungsrechte am Logo habe und es in Werbemitteln verwendet werden darf.
            </span>
          </label>
        )}
      </div>

      <Button type="submit" disabled={busy}>
        {busy && <Loader2 className="h-4 w-4 animate-spin" />} Speichern
      </Button>
    </form>
  );
}

export function BrandLoeschen({ brand }: { brand: BrandKurz }) {
  const [offen, setOffen] = useState(false);
  const [eingabe, setEingabe] = useState("");
  const [busy, setBusy] = useState(false);

  async function loeschen() {
    setBusy(true);
    try {
      const res = await fetch(`/api/clients/${brand.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      toast.success(`${brand.name} gelöscht`);
      // Voller Seitenaufruf, damit Liste und aktive Brand frisch vom Server kommen
      window.location.assign("/tagesreport");
    } catch {
      toast.error("Löschen fehlgeschlagen");
      setBusy(false);
    }
  }

  if (!offen) {
    return (
      <Button type="button" variant="destructive" onClick={() => setOffen(true)}>
        Brand löschen
      </Button>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-[13px] text-slate-600">
        Tippe <strong className="font-semibold text-slate-900">{brand.name}</strong> ein, um zu bestätigen.
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input value={eingabe} onChange={(e) => setEingabe(e.target.value)} placeholder={brand.name} className="sm:max-w-xs" autoFocus aria-label="Name der Brand zur Bestätigung" />
        <Button type="button" variant="destructive" disabled={busy || eingabe.trim() !== brand.name} onClick={loeschen}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Endgültig löschen
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setOffen(false);
            setEingabe("");
          }}
        >
          Abbrechen
        </Button>
      </div>
    </div>
  );
}
