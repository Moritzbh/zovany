"use client";

/**
 * SHOPIFY VERBINDEN · Karte für Tagesreport, Kundeneinstellungen und das Onboarding.
 * Entweder über die Zovany-App (OAuth) oder per Admin-API-Token einer eigenen App im Shop-Admin.
 */

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * Rahmen um das Formular: im Onboarding und in den alten Kundeneinstellungen eine eigene Karte (Standard),
 * in den Brand-Einstellungen sitzt es in einer aufgeklappten Zeile und bekommt keine zweite Karte (`ohneRahmen`).
 */
function Rahmen({ ohneRahmen, titel, text, children }: { ohneRahmen: boolean; titel: string; text: React.ReactNode; children: React.ReactNode }) {
  if (ohneRahmen) {
    return (
      <div className="space-y-3">
        <div>
          <h3 className="text-[14px] font-semibold text-slate-900">{titel}</h3>
          <div className="mt-1 max-w-[75ch] text-[13px] leading-relaxed text-slate-500">{text}</div>
        </div>
        {children}
      </div>
    );
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{titel}</CardTitle>
        <CardDescription>{text}</CardDescription>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export function ShopifyVerbinden({
  clientId,
  appKonfiguriert,
  appScopes,
  onConnected,
  ohneRahmen = false,
}: {
  clientId: string;
  appKonfiguriert: boolean;
  appScopes: string[];
  onConnected: () => void;
  /** ohne eigene Karte, für die Zeilen der Brand-Einstellungen */
  ohneRahmen?: boolean;
}) {
  const [shopDomain, setShopDomain] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [manuell, setManuell] = useState(!appKonfiguriert);

  const domainOk = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/i.test(shopDomain.trim());

  if (!manuell) {
    return (
      <Rahmen
        ohneRahmen={ohneRahmen}
        titel="Shopify über die Zovany-App verbinden"
        text={
          <>
            Ein Klick: Shopify fragt den Händler, ob Zovany die Bestellungen lesen darf. Danach kommen Bestellungen, Erstattungen, Storno, Versand und die Herkunft je Bestellung direkt aus Shopify, neue Bestellungen meldet Shopify per Webhook.
            Gelesene Rechte: {appScopes.join(", ")}.
          </>
        }
      >
          <div className="grid gap-3 md:grid-cols-[260px_auto_auto]">
            <div className="space-y-1">
              <Label htmlFor="shopDomainApp">Shop-Domain</Label>
              <Input id="shopDomainApp" value={shopDomain} onChange={(e) => setShopDomain(e.target.value)} placeholder="alpenquell-demo.myshopify.com" />
            </div>
            <div className="flex items-end">
              <Button
                type="button"
                disabled={!domainOk}
                onClick={() => {
                  window.location.href = `/api/shopify/install?client=${encodeURIComponent(clientId)}&shop=${encodeURIComponent(shopDomain.trim().toLowerCase())}`;
                }}
              >
                Bei Shopify installieren
              </Button>
            </div>
            <div className="flex items-end">
              <Button type="button" variant="ghost" onClick={() => setManuell(true)}>Stattdessen Token eintragen</Button>
            </div>
          </div>
      </Rahmen>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/shopify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shopDomain, accessToken }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Verbindung fehlgeschlagen");
        return;
      }
      toast.success(`Shopify verbunden: ${data.shop}${data.fehlend?.length ? ` (ohne ${data.fehlend.join(", ")})` : ""}`);
      setAccessToken("");
      onConnected();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Rahmen
      ohneRahmen={ohneRahmen}
      titel="Shopify direkt verbinden"
      text={
        <>
          Bestellungen, Erstattungen mit Zeitpunkt, Storno vor oder nach dem Versand und die Herkunft je Bestellung (UTM, Referrer) kommen dann direkt aus Shopify.
          Im Shopify-Admin: Einstellungen → Apps und Vertriebskanäle → Apps entwickeln → App erstellen → Admin-API-Zugriffsbereiche{" "}
          <code>read_orders</code>, <code>read_all_orders</code>, <code>read_customers</code>, <code>read_products</code>, <code>read_inventory</code>, <code>read_fulfillments</code>, <code>read_reports</code>, <code>read_content</code>, <code>read_legal_policies</code> → installieren → Admin-API-Zugriffstoken (shpat_…) einmalig kopieren.
          Der Token wird verschlüsselt gespeichert und live geprüft.
        </>
      }
    >
        <form onSubmit={submit} className="grid gap-3 md:grid-cols-[260px_1fr_auto]">
          <div className="space-y-1">
            <Label htmlFor="shopDomain">Shop-Domain</Label>
            <Input id="shopDomain" value={shopDomain} onChange={(e) => setShopDomain(e.target.value)} placeholder="alpenquell-demo.myshopify.com" required />
          </div>
          <div className="space-y-1">
            <Label htmlFor="shopifyToken">Admin-API-Zugriffstoken</Label>
            <Input id="shopifyToken" type="password" value={accessToken} onChange={(e) => setAccessToken(e.target.value)} placeholder="shpat_…" required autoComplete="off" />
          </div>
          <div className="flex items-end">
            <Button type="submit" disabled={busy || !accessToken || !shopDomain}>
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Verbinden
            </Button>
          </div>
        </form>
    </Rahmen>
  );
}
