"use client";

/**
 * ANSCHLUSS · Karten in den Einstellungen der Brand (E-Com-Motor).
 * Shopify verbinden und Status, Datenimport (Meta und Shopify) anstoßen und beobachten, Markenprofil ableiten.
 * Meta selbst bleibt beim bestehenden MetaConnectButton.
 */

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Loader2, RefreshCw, ShoppingBag, Sparkles, Store } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ShopifyVerbinden } from "@/components/features/shopify-verbinden";
import type { BrandProfileData, BrandProfileInputStats } from "@/types/growth-loop";

// ---------- Shopify ----------

interface ShopifyStatus {
  connected: boolean;
  connection?: { shopDomain: string; shopName?: string | null; installVia?: string; lastError?: string | null; webhooksAt?: string | null } | null;
  scopesFehlend: string[];
  appKonfiguriert: boolean;
  appScopes: string[];
}

export function ShopifyAnschlussCard({ clientId }: { clientId: string }) {
  const [status, setStatus] = useState<ShopifyStatus | null>(null);
  const [zeigeVerbinden, setZeigeVerbinden] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/clients/${clientId}/shopify`);
      if (res.ok) setStatus(await res.json());
    } catch {
      // still
    }
  }, [clientId]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="animate-app-fade-in-up app-stagger-3 rounded-xl border border-slate-100 bg-white p-6">
      <div className="flex items-center gap-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50">
          <Store className="h-4 w-4 text-emerald-600" />
        </div>
        <div>
          <h3 className="text-[15px] font-semibold text-slate-900">Shopify</h3>
          <p className="text-[12px] text-slate-500">Produkte, Varianten, Einkaufspreise, Kollektionen und Bestellungen kommen direkt aus dem Shop.</p>
        </div>
      </div>
      <div className="mt-4 space-y-3">
        {status?.connected ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <span>
                Verbunden: <strong>{status.connection?.shopName || status.connection?.shopDomain}</strong>
                {status.connection?.installVia === "oauth" ? " · über die Zovany-App" : " · per Token"}
                {status.scopesFehlend.length > 0 && <span className="text-amber-700"> · fehlende Rechte: {status.scopesFehlend.join(", ")}</span>}
                {status.connection?.lastError && <span className="text-amber-700"> · letzter Fehler: {status.connection.lastError}</span>}
              </span>
            </div>
            <div className="flex gap-1">
              <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setZeigeVerbinden((v) => !v)}>Neu verbinden</Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs text-red-700"
                onClick={async () => {
                  if (!confirm("Shopify-Verbindung trennen? Importierte Produkte, Bestellungen und Reports bleiben erhalten.")) return;
                  await fetch(`/api/clients/${clientId}/shopify`, { method: "DELETE" });
                  toast.success("Shopify getrennt");
                  load();
                }}
              >
                Trennen
              </Button>
            </div>
          </div>
        ) : status ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
            <span>Noch nicht verbunden.</span>
            <Button size="sm" className="h-8" onClick={() => setZeigeVerbinden((v) => !v)}>Shopify verbinden</Button>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Lade …</div>
        )}
        {zeigeVerbinden && status && (
          <ShopifyVerbinden
            clientId={clientId}
            appKonfiguriert={status.appKonfiguriert}
            appScopes={status.appScopes}
            onConnected={() => {
              setZeigeVerbinden(false);
              load();
            }}
          />
        )}
      </div>
    </div>
  );
}

// ---------- Datenimport ----------

interface ImportStatus {
  status?: string | null;
  lastRun?: Record<string, unknown> | null;
  [key: string]: unknown;
}

/**
 * `fehlt`: Name der Quelle, die noch nicht verbunden ist. Dann sind die Knöpfe gesperrt und die Zeile verweist auf die Verbindungen.
 * `ohneRahmen`: ohne eigenen Kasten, für die aufgeklappte Verbindungszeile in den Brand-Einstellungen.
 */
export function ImportZeile({
  titel,
  hinweis,
  endpoint,
  clientId,
  fehlt,
  ohneRahmen = false,
}: {
  titel: string;
  hinweis: string;
  endpoint: string;
  clientId: string;
  fehlt?: string | null;
  ohneRahmen?: boolean;
}) {
  const [status, setStatus] = useState<ImportStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [offen, setOffen] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/clients/${clientId}/${endpoint}`);
      if (res.ok) setStatus(await res.json());
      else setStatus({ status: "unbekannt" });
    } catch {
      setStatus({ status: "unbekannt" });
    }
  }, [clientId, endpoint]);

  useEffect(() => {
    load();
  }, [load]);

  async function starten(scope: "initial" | "daily") {
    setBusy(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/${endpoint}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scope }) });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || d.message || "Import fehlgeschlagen");
      toast.success(d.message || "Import gestartet");
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Import fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  // Die Antwort der Import-Routen wird als Schlüssel-Wert-Liste gezeigt, damit die Karte unabhängig von Details bleibt.
  const felder = status
    ? Object.entries(status).filter(([k, v]) => k !== "message" && v !== null && v !== undefined && typeof v !== "object")
    : [];
  const lauf = (status?.lastRun ?? status?.letzterLauf ?? null) as Record<string, unknown> | null;

  return (
    <div className={ohneRahmen ? "text-sm" : "rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2.5 text-sm"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="font-medium text-slate-800">{titel}</div>
          <div className="text-xs text-slate-500">{hinweis}</div>
          {ohneRahmen && typeof status?.message === "string" && <div className="mt-1 text-xs text-slate-700">{status.message}</div>}
          {fehlt && (
            <Link href="/brand#verbindungen" className="mt-1 inline-block text-xs font-medium text-orange-600 hover:text-orange-700">
              Erst {fehlt} verbinden
            </Link>
          )}
        </div>
        <div className="flex items-center gap-1">
          <Button size="sm" variant="outline" className="h-8 text-xs" disabled={busy || !!fehlt} onClick={() => starten("daily")}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} Nachziehen
          </Button>
          <Button size="sm" className="h-8 text-xs" disabled={busy || !!fehlt} onClick={() => { if (confirm("Alles neu importieren? Das kann bei großen Konten mehrere Läufe brauchen und läuft im Hintergrund weiter.")) starten("initial"); }}>
            Alles importieren
          </Button>
        </div>
      </div>
      {(felder.length > 0 || lauf) && (
        <button type="button" onClick={() => setOffen((v) => !v)} className="mt-2 flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800">
          {offen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />} Stand
        </button>
      )}
      {offen && (
        <dl className="mt-1 grid gap-x-4 gap-y-0.5 text-xs text-slate-600 sm:grid-cols-2">
          {felder.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-2"><dt className="text-slate-400">{k}</dt><dd className="truncate">{String(v)}</dd></div>
          ))}
          {lauf && Object.entries(lauf).filter(([, v]) => v !== null && typeof v !== "object").map(([k, v]) => (
            <div key={`lauf-${k}`} className="flex justify-between gap-2"><dt className="text-slate-400">Lauf: {k}</dt><dd className="truncate">{String(v)}</dd></div>
          ))}
        </dl>
      )}
    </div>
  );
}

/**
 * Import-Knöpfe gibt es nur für verbundene Quellen. Den Status kann die Seite mitgeben (`verbunden`),
 * sonst lädt die Karte ihn selbst. Solange er unbekannt ist, bleiben die Knöpfe wie bisher bedienbar.
 */
export function DatenimportCard({ clientId, verbunden }: { clientId: string; verbunden?: { meta?: boolean; shopify?: boolean } }) {
  const [geladen, setGeladen] = useState<{ meta?: boolean; shopify?: boolean }>({});
  const selbstLaden = verbunden === undefined;

  useEffect(() => {
    if (!selbstLaden) return;
    let aktiv = true;
    async function hole(pfad: string): Promise<Record<string, unknown> | null> {
      try {
        const res = await fetch(`/api/clients/${clientId}/${pfad}`);
        return res.ok ? ((await res.json()) as Record<string, unknown>) : null;
      } catch {
        return null;
      }
    }
    void Promise.all([hole("meta"), hole("shopify")]).then(([meta, shopify]) => {
      if (!aktiv) return;
      setGeladen({
        meta: meta ? !!meta.connected && !!meta.adAccountId : undefined,
        shopify: shopify ? !!shopify.connected : undefined,
      });
    });
    return () => {
      aktiv = false;
    };
  }, [clientId, selbstLaden]);

  const stand = verbunden ?? geladen;
  return (
    <div className="animate-app-fade-in-up app-stagger-3 rounded-xl border border-slate-100 bg-white p-6">
      <div className="flex items-center gap-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50">
          <ShoppingBag className="h-4 w-4 text-indigo-600" />
        </div>
        <div>
          <h3 className="text-[15px] font-semibold text-slate-900">Datenimport</h3>
          <p className="text-[12px] text-slate-500">Läuft nach dem Verbinden von selbst und danach jede Nacht. Hier lässt er sich anstoßen und prüfen.</p>
        </div>
      </div>
      <div className="mt-4 space-y-2">
        <ImportZeile clientId={clientId} endpoint="meta-import" fehlt={stand.meta === false ? "Meta" : null} titel="Meta: Anzeigen und Tageszahlen" hinweis="Alle Anzeigen mit Text, Bild, Video, Tageszahlen und Aufschlüsselungen." />
        <ImportZeile clientId={clientId} endpoint="shopify-import" fehlt={stand.shopify === false ? "Shopify" : null} titel="Shopify: Produkte und Bestellungen" hinweis="Produkte, Varianten, Einkaufspreise, Kollektionen, Bestellungen der letzten 60 Tage." />
      </div>
    </div>
  );
}

// ---------- Markenprofil ----------

interface ProfilAntwort {
  claude: boolean;
  grundlage: { produkte: number; anzeigen: number; bestellungen: number };
  profil: { version: number; summary: string; data: BrandProfileData; inputStats: BrandProfileInputStats | null; model: string | null; costCents: number; stand: string } | null;
}

/** `ohneRahmen`: ohne Karte und Kopf, wenn die Seite den Abschnitt selbst betitelt (Brand-Einstellungen). */
export function MarkenprofilCard({ clientId, ohneRahmen = false }: { clientId: string; ohneRahmen?: boolean }) {
  const [antwort, setAntwort] = useState<ProfilAntwort | null>(null);
  const [busy, setBusy] = useState(false);
  const [offen, setOffen] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/clients/${clientId}/markenprofil`);
      if (res.ok) setAntwort(await res.json());
    } catch {
      // still
    }
  }, [clientId]);

  useEffect(() => {
    load();
  }, [load]);

  async function ableiten() {
    setBusy(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/markenprofil`, { method: "POST" });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Markenprofil fehlgeschlagen");
      toast.success(d.message || "Markenprofil erstellt");
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Markenprofil fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  const p = antwort?.profil ?? null;
  const d = p?.data ?? null;
  const grundlageDa = !!antwort && (antwort.grundlage.produkte > 0 || antwort.grundlage.anzeigen > 0);

  const knopf = (
    <Button size="sm" variant={ohneRahmen && p ? "outline" : "default"} className="h-8 gap-1.5" disabled={busy || !antwort?.claude || !grundlageDa} onClick={ableiten}>
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />} {p ? "Neu ableiten" : "Markenprofil ableiten"}
    </Button>
  );

  return (
    <div className={ohneRahmen ? "" : "animate-app-fade-in-up app-stagger-4 rounded-xl border border-slate-100 bg-white p-6"}>
      {ohneRahmen ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[13px] text-slate-500">
            {antwort
              ? `Grundlage: ${antwort.grundlage.produkte} Produkte, ${antwort.grundlage.bestellungen} Bestellungen, ${antwort.grundlage.anzeigen} Anzeigen${grundlageDa ? "" : ". Noch nichts importiert, erst Meta oder Shopify verbinden."}`
              : "Lade …"}
          </p>
          {knopf}
        </div>
      ) : (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50">
              <Sparkles className="h-4 w-4 text-amber-600" />
            </div>
            <div>
              <h3 className="text-[15px] font-semibold text-slate-900">Markenprofil</h3>
              <p className="text-[12px] text-slate-500">Claude liest Katalog, Bestseller und Anzeigen und leitet Nische, Avatar, Angebote, Angles und Hooks ab. Grundlage für Morgenbrief und Vorschläge.</p>
            </div>
          </div>
          {knopf}
        </div>
      )}

      <div className={ohneRahmen ? "mt-3 space-y-3 text-sm" : "mt-4 space-y-3 text-sm"}>
        {antwort && !antwort.claude && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> Claude ist nicht eingerichtet (Einstellungen, eigene Schlüssel, Anthropic).
          </div>
        )}
        {antwort && !ohneRahmen && (
          <div className="text-xs text-slate-500">
            Grundlage: {antwort.grundlage.produkte} Produkte · {antwort.grundlage.bestellungen} Bestellungen · {antwort.grundlage.anzeigen} Anzeigen
            {!grundlageDa && " · noch nichts importiert, erst Meta oder Shopify verbinden"}
          </div>
        )}
        {busy && <div className="flex items-center gap-2 text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Claude liest Shop und Anzeigen, das dauert ein bis zwei Minuten …</div>}
        {p && d && (
          <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
            <div className="text-xs text-slate-500">Version {p.version} · {new Date(p.stand).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}{p.model ? ` · ${p.model}` : ""}</div>
            <p className="mt-1 text-slate-800">{p.summary}</p>
            <button type="button" onClick={() => setOffen((v) => !v)} className="mt-2 flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800">
              {offen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />} Details
            </button>
            {offen && (
              <div className="mt-2 grid gap-3 text-sm sm:grid-cols-2">
                <Abschnitt titel="Marke" zeilen={[`Nische: ${d.marke.nische}`, `Kategorie: ${d.marke.kategorie}`, `Land, Sprache, Währung: ${d.marke.land}, ${d.marke.sprache}, ${d.marke.waehrung}`, `Ansprache: ${d.marke.ansprache}`, `Tonalität: ${d.marke.tonalitaet}`, `Versprechen: ${d.marke.markenversprechen}`]} />
                <Abschnitt titel="Avatar" zeilen={[d.avatar.beschreibung, `${d.avatar.alter}, ${d.avatar.geschlecht}`, `Situation: ${d.avatar.situation}`, `Schmerzpunkte: ${d.avatar.schmerzpunkte.join("; ")}`, `Wünsche: ${d.avatar.wuensche.join("; ")}`, `Einwände: ${d.avatar.einwaende.join("; ")}`]} />
                <Abschnitt titel="Produkte" zeilen={d.produkte.map((x) => `${x.name} (${x.rolle}${x.preis !== null ? `, ${x.preis} ${d.preisanker.waehrung}` : ""}${x.margeProzent !== null ? `, Marge ${x.margeProzent} %` : ""}): ${x.nutzen}`)} />
                <Abschnitt titel="Angebote und Preisanker" zeilen={[...d.angebote.map((a) => `${a.name} (${a.art}): ${a.beschreibung}, ${a.preis}`), `Einstieg ${d.preisanker.einstieg ?? "?"}, Kern ${d.preisanker.kern ?? "?"}, oben ${d.preisanker.oben ?? "?"}, AOV ${d.preisanker.aov ?? "?"} ${d.preisanker.waehrung}`]} />
                <Abschnitt titel="Was läuft" zeilen={d.wasLaeuft.map((w) => `${w.anzeige}: ${w.warumEsLaeuft} (Angle ${w.angle}, Hook ${w.hook}, ${w.format})`)} />
                <Abschnitt titel="Angles" zeilen={d.angles.map((a) => `${a.name} (${a.status}): ${a.beschreibung}. Beleg: ${a.beleg}`)} />
                <Abschnitt titel="Hooks" zeilen={d.hooks} />
                <Abschnitt titel="Bildsprache und Rahmen" zeilen={[d.bildsprache, d.wettbewerbsRahmen]} />
                <Abschnitt titel="Offene Fragen" zeilen={d.offeneFragen} />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Abschnitt({ titel, zeilen }: { titel: string; zeilen: string[] }) {
  const gefuellt = zeilen.filter((z) => z && z.trim());
  if (!gefuellt.length) return null;
  return (
    <div>
      <div className="text-[12px] font-semibold text-slate-500">{titel}</div>
      <ul className="mt-1 space-y-0.5 text-slate-700">
        {gefuellt.map((z, i) => (
          <li key={i}>{z}</li>
        ))}
      </ul>
    </div>
  );
}
