"use client";

/**
 * VERBINDEN · Formulare für Venon, Sellerboard und Klaviyo (Schlüssel oder Link einfügen, live geprüft).
 * Früher lokal im Tagesreport, jetzt in den Brand-Einstellungen.
 */

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

async function sende(url: string, body: unknown) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, data };
}

export function VenonVerbinden({ clientId, onConnected }: { clientId: string; onConnected: () => void }) {
  const [apiKey, setApiKey] = useState("");
  const [shopHandle, setShopHandle] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const { ok, data } = await sende(`/api/clients/${clientId}/venon`, { apiKey, shopHandle: shopHandle || null });
      if (!ok) {
        toast.error(data.error || "Verbindung fehlgeschlagen");
        return;
      }
      toast.success("Venon verbunden");
      setApiKey("");
      onConnected();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <p className="text-[13px] text-slate-500">
        Im Venon-Dashboard einen Schlüssel mit den Scopes analytics:read und cost:read anlegen und hier einfügen. Er wird verschlüsselt gespeichert und live geprüft.
      </p>
      <div className="grid gap-3 md:grid-cols-[1fr_220px_auto]">
        <div className="space-y-1">
          <Label htmlFor={`venonKey-${clientId}`}>Venon API-Key</Label>
          <Input id={`venonKey-${clientId}`} type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="vnon_…" required autoComplete="off" />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`venonShop-${clientId}`}>Shop (optional)</Label>
          <Input id={`venonShop-${clientId}`} value={shopHandle} onChange={(e) => setShopHandle(e.target.value)} placeholder="z. B. alpenquell-demo" />
        </div>
        <div className="flex items-end">
          <Button type="submit" disabled={busy || !apiKey}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Verbinden
          </Button>
        </div>
      </div>
    </form>
  );
}

export function SellerboardVerbinden({ clientId, onConnected }: { clientId: string; onConnected: () => void }) {
  const [feedUrl, setFeedUrl] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const { ok, data } = await sende(`/api/clients/${clientId}/sellerboard`, { feedUrl });
      if (!ok) throw new Error(data.error || "Sellerboard konnte nicht verbunden werden");
      toast.success(`Sellerboard verbunden: ${data.tage} Tage im Feed${data.von ? ` (${data.von} bis ${data.bis})` : ""}`);
      setFeedUrl("");
      onConnected();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Fehler");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <p className="text-[13px] text-slate-500">
        In Sellerboard unter Settings, Automations einen Report „Dashboard“ anlegen: Gruppierung by Product/Day, letzte 30 Tage, täglich, CSV, Zustellung „Link“. Den Link hier einfügen. Er trägt ein persönliches Token, wird verschlüsselt gespeichert und live geprüft.
      </p>
      <div className="grid gap-3 md:grid-cols-[1fr_auto]">
        <div className="space-y-1">
          <Label htmlFor={`sellerboardUrl-${clientId}`}>Report-Link</Label>
          <Input id={`sellerboardUrl-${clientId}`} type="password" value={feedUrl} onChange={(e) => setFeedUrl(e.target.value)} placeholder="https://app.sellerboard.com/…" required autoComplete="off" />
        </div>
        <div className="flex items-end">
          <Button type="submit" disabled={busy || !feedUrl}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Verbinden
          </Button>
        </div>
      </div>
    </form>
  );
}

export function KlaviyoVerbinden({ clientId, onConnected }: { clientId: string; onConnected: () => void }) {
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const { ok, data } = await sende(`/api/clients/${clientId}/klaviyo`, { apiKey });
      if (!ok) throw new Error(data.error || "Klaviyo konnte nicht verbunden werden");
      toast.success("Klaviyo verbunden");
      setApiKey("");
      onConnected();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Fehler");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <p className="text-[13px] text-slate-500">
        In Klaviyo unter Einstellungen, API-Schlüssel einen privaten Schlüssel mit „Metriken: Lesen“ und „Events: Lesen“ anlegen und hier einfügen. Schlüssel mit weitergehenden Rechten lehnt Zovany ab. Aus dem Kauf-Ereignis übernimmt Zovany nur Bestellnummer und UTM-Werte, der Rest wird sofort verworfen.
      </p>
      <div className="grid gap-3 md:grid-cols-[1fr_auto]">
        <div className="space-y-1">
          <Label htmlFor={`klaviyoKey-${clientId}`}>Privater API-Schlüssel</Label>
          <Input id={`klaviyoKey-${clientId}`} type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="pk_…" required autoComplete="off" />
        </div>
        <div className="flex items-end">
          <Button type="submit" disabled={busy || !apiKey}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Verbinden
          </Button>
        </div>
      </div>
    </form>
  );
}
