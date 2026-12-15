"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

interface Daten {
  shop: string;
  pending: { shopName: string | null; scopes: string[] | null; createdAt: string } | null;
  clients: Array<{ id: string; name: string; shopifyConnection: { shopDomain: string; status: string } | null }>;
}

export function ShopifyZuordnen({ shop }: { shop: string }) {
  const [daten, setDaten] = useState<Daten | null>(null);
  const [clientId, setClientId] = useState("");
  const [busy, setBusy] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/shopify/claim?shop=${encodeURIComponent(shop)}`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "Laden fehlgeschlagen");
        setDaten(d);
        if (d.clients?.length === 1) setClientId(d.clients[0].id);
      })
      .catch((e) => setFehler(e instanceof Error ? e.message : "Laden fehlgeschlagen"));
  }, [shop]);

  async function zuordnen() {
    setBusy(true);
    try {
      const res = await fetch("/api/shopify/claim", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ shop, clientId }) });
      const d = await res.json();
      if (!res.ok) {
        toast.error(d.error || "Zuordnung fehlgeschlagen");
        return;
      }
      toast.success("Shopify verbunden");
      // Brand aktiv setzen (Cookie) und weiter; eine API-Route braucht eine echte Navigation, kein router.push
      window.location.assign(`/api/aktive-brand?brand=${encodeURIComponent(clientId)}&weiter=${encodeURIComponent("/brand?shopify=ok")}`);
    } finally {
      setBusy(false);
    }
  }

  if (fehler) return <p className="text-sm text-red-600">{fehler}</p>;
  if (!daten) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Lade …</p>;
  if (!daten.pending) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Keine offene Installation</CardTitle>
          <CardDescription>Für {shop} liegt keine offene Installation vor. Entweder ist der Shop schon zugeordnet, oder die Installation im Shopify-Admin wurde nicht abgeschlossen. Öffne die App im Shopify-Admin unter Apps → Zovany, dann geht es hier weiter.</CardDescription>
        </CardHeader>
      </Card>
    );
  }
  const belegt = daten.clients.find((c) => c.id === clientId)?.shopifyConnection;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{daten.pending.shopName || shop}</CardTitle>
        <CardDescription>Gelesene Rechte: {(daten.pending.scopes || []).join(", ") || "unbekannt"}.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {daten.clients.length === 0 ? (
          <p className="text-sm text-muted-foreground">Deine Agentur hat noch keinen Kunden. Lege zuerst unter Kunden einen an, dann komm über den Shopify-Admin (Apps → Zovany) hierher zurück.</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-[1fr_auto]">
            <Select value={clientId} onValueChange={(v) => v && setClientId(v)}>
              <SelectTrigger><SelectValue placeholder="Kunde wählen">{daten.clients.find((c) => c.id === clientId)?.name}</SelectValue></SelectTrigger>
              <SelectContent>
                {daten.clients.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}{c.shopifyConnection?.status === "active" ? ` (bereits ${c.shopifyConnection.shopDomain})` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button onClick={zuordnen} disabled={!clientId || busy}>
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Zuordnen
            </Button>
          </div>
        )}
        {belegt?.status === "active" && belegt.shopDomain !== shop && (
          <p className="text-xs text-amber-600">Dieser Kunde ist schon mit {belegt.shopDomain} verbunden. Die Zuordnung ersetzt diese Verbindung.</p>
        )}
      </CardContent>
    </Card>
  );
}
