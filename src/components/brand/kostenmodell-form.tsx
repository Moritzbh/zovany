"use client";

/**
 * KOSTENMODELL UND GRENZWERTE der Brand (gespeichert an der Venon-Verbindung).
 * Venon führt Versand und Zahlungsgebühr je Bestellung mit 0; diese Werte machen aus Venons CM1 einen konservativen DB1.
 * Seit Stufe 2 (03.10.2026) dazu: Zeitzone und Währung des Shops, Wertbasis des Meta-Pixels und das
 * Post-Purchase-Upsell-Setup (Regeln je Positionstitel), damit der Tagesreport den Checkout-Wert je Bestellung kennt.
 * Leere Felder bei Stop-Loss und CPA-Grenzen heißen „nicht gesetzt“.
 */

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { MetaWertBasis, TagesreportSettings, UpsellRegel } from "@/types/tagesreport";

type ZahlFeld = Exclude<
  { [K in keyof TagesreportSettings]: TagesreportSettings[K] extends number | null | undefined ? K : never }[keyof TagesreportSettings],
  undefined
>;

const FELDER: Array<{ key: ZahlFeld; label: string; hint: string }> = [
  { key: "versandJeBestellung", label: "Versand je Bestellung", hint: "Ist-Kosten aus Sellerboard oder Versanddienstleister" },
  { key: "pickpackJePaket", label: "Verpackung je Paket", hint: "" },
  { key: "pickpackJeArtikel", label: "Verpackung je Artikel", hint: "" },
  { key: "gebuehrSatz", label: "Zahlungsgebühr, Anteil (0,0427 = 4,27 %)", hint: "" },
  { key: "gebuehrFix", label: "Zahlungsgebühr fix", hint: "" },
  { key: "mwst", label: "MwSt (0,19)", hint: "" },
  { key: "kleinstbestellungBrutto", label: "Kleinstbestellung unter", hint: "Prämien und Gutscheine, nicht im AOV. 0 = keine Grenze" },
  { key: "cpaSkalieren", label: "CPA skalieren unter", hint: "20 % DB2-Marge, leer = nicht gesetzt" },
  { key: "cpaHalten", label: "CPA halten bis", hint: "10 % DB2-Marge, leer = nicht gesetzt" },
  { key: "cpaBreakEven", label: "Break-even-CPA", hint: "DB1 je Bestellung, leer = nicht gesetzt" },
  { key: "breakEvenRoas", label: "Break-even-ROAS", hint: "wie Meta misst, leer = nicht gesetzt" },
  { key: "stopLossSpend", label: "Stop-Loss: Spend ohne Kauf", hint: "Tag stoppen, leer = aus" },
  { key: "positionsIdSchritt", label: "Positions-ID-Schritt", hint: "Abstand der Positions-IDs im Checkout, Standard 32768" },
];

const WERT_BASEN: Array<{ wert: MetaWertBasis; label: string }> = [
  { wert: "auto", label: "auto (brutto und ohne Versand prüfen)" },
  { wert: "brutto", label: "brutto (mit Versand)" },
  { wert: "ohneVersand", label: "ohne Versand" },
];

type RegelForm = { titelMuster: string; preis: string; jeStueckAbZwei: string; rabattSatz: string };

const regelAlsForm = (r: UpsellRegel): RegelForm => ({
  titelMuster: r.titelMuster,
  preis: r.preis === undefined ? "" : String(r.preis),
  jeStueckAbZwei: r.jeStueckAbZwei === undefined ? "" : String(r.jeStueckAbZwei),
  rabattSatz: r.rabattSatz === undefined ? "" : String(r.rabattSatz),
});

const zahlText = (v: number | null | undefined): string => (v === null || v === undefined ? "" : String(v));

export function KostenmodellForm({
  clientId,
  settings,
  defaults,
  shopHandle,
  onSaved,
}: {
  clientId: string;
  settings: TagesreportSettings;
  defaults: TagesreportSettings;
  shopHandle: string;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<Record<string, string>>(() => Object.fromEntries(FELDER.map((f) => [f.key, zahlText(settings[f.key])])));
  const [label, setLabel] = useState(settings.kleinstbestellungLabel);
  const [handle, setHandle] = useState(shopHandle);
  const [zeitzone, setZeitzone] = useState(settings.zeitzone ?? "");
  const [waehrung, setWaehrung] = useState(settings.waehrung ?? "");
  const [wertBasis, setWertBasis] = useState<MetaWertBasis>(settings.metaWertBasis ?? "auto");
  const [regeln, setRegeln] = useState<RegelForm[]>(() => (settings.upsellRegeln ?? []).map(regelAlsForm));
  const [busy, setBusy] = useState(false);

  function regelSetzen(i: number, patch: Partial<RegelForm>) {
    setRegeln((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const upsellRegeln = regeln
        .filter((r) => r.titelMuster.trim())
        .map((r) => ({
          titelMuster: r.titelMuster.trim(),
          preis: r.preis.trim() || undefined,
          jeStueckAbZwei: r.jeStueckAbZwei.trim() || undefined,
          rabattSatz: r.rabattSatz.trim() || undefined,
        }));
      const body = {
        shopHandle: handle || null,
        settings: {
          ...form,
          kleinstbestellungLabel: label,
          zeitzone: zeitzone.trim(),
          waehrung: waehrung.trim(),
          metaWertBasis: wertBasis,
          upsellRegeln,
        },
      };
      const res = await fetch(`/api/clients/${clientId}/venon`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        toast.error(d.error || "Speichern fehlgeschlagen");
        return;
      }
      toast.success("Gespeichert. Der Tagesreport rechnet beim nächsten Laden damit.");
      onSaved();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-5">
      <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        {FELDER.map((f) => (
          <div key={f.key} className="space-y-1">
            <Label htmlFor={`km-${f.key}`}>{f.label}</Label>
            <Input id={`km-${f.key}`} inputMode="decimal" value={form[f.key]} onChange={(e) => setForm((s) => ({ ...s, [f.key]: e.target.value }))} placeholder={zahlText(defaults[f.key]) || "nicht gesetzt"} />
            {f.hint && <p className="text-[11px] text-slate-400">{f.hint}</p>}
          </div>
        ))}
        <div className="space-y-1">
          <Label htmlFor="km-kleinstLabel">Bezeichnung Kleinstbestellungen</Label>
          <Input id="km-kleinstLabel" value={label} onChange={(e) => setLabel(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="km-handle">Shop</Label>
          <Input id="km-handle" value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="z. B. alpenquell-demo" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="km-zeitzone">Zeitzone des Shops (IANA)</Label>
          <Input id="km-zeitzone" value={zeitzone} onChange={(e) => setZeitzone(e.target.value)} placeholder="leer = aus Shopify, sonst Werbekonto" />
          <p className="text-[11px] text-slate-400">z. B. Europe/Berlin. Tagesgrenzen und Uhrzeiten im Report.</p>
        </div>
        <div className="space-y-1">
          <Label htmlFor="km-waehrung">Währung des Shops</Label>
          <Input id="km-waehrung" value={waehrung} onChange={(e) => setWaehrung(e.target.value)} placeholder="leer = aus Shopify" />
          <p className="text-[11px] text-slate-400">Weicht das Werbekonto ab, findet keine Wertsuche statt.</p>
        </div>
        <div className="space-y-1">
          <Label htmlFor="km-wertbasis">Wertbasis des Meta-Pixels</Label>
          <select
            id="km-wertbasis"
            value={wertBasis}
            onChange={(e) => setWertBasis(e.target.value as MetaWertBasis)}
            className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-[13px] text-slate-900"
          >
            {WERT_BASEN.map((b) => (
              <option key={b.wert} value={b.wert}>
                {b.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-2">
        <div>
          <p className="text-[13px] font-medium text-slate-900">Post-Purchase-Upsell-Regeln</p>
          <p className="text-[11px] text-slate-400">
            Je Regel ein Teil des Positionstitels und entweder ein fester Preis (und ab 2 Stück je Stück) oder ein Rabattsatz auf den Listenpreis (0,25 = 25 %). Ohne Regel zählt der Listenpreis der nachträglichen Position.
          </p>
        </div>
        {regeln.map((r, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[2fr_1fr_1fr_1fr_auto]">
            <Input aria-label="Titelmuster" value={r.titelMuster} onChange={(e) => regelSetzen(i, { titelMuster: e.target.value })} placeholder="Titelmuster, z. B. Classic" />
            <Input aria-label="Preis" inputMode="decimal" value={r.preis} onChange={(e) => regelSetzen(i, { preis: e.target.value })} placeholder="Preis" />
            <Input aria-label="Je Stück ab zwei" inputMode="decimal" value={r.jeStueckAbZwei} onChange={(e) => regelSetzen(i, { jeStueckAbZwei: e.target.value })} placeholder="je Stück ab 2" />
            <Input aria-label="Rabattsatz" inputMode="decimal" value={r.rabattSatz} onChange={(e) => regelSetzen(i, { rabattSatz: e.target.value })} placeholder="Rabattsatz" />
            <Button type="button" variant="outline" onClick={() => setRegeln((rs) => rs.filter((_, j) => j !== i))}>
              Entfernen
            </Button>
          </div>
        ))}
        <Button type="button" variant="outline" onClick={() => setRegeln((rs) => [...rs, { titelMuster: "", preis: "", jeStueckAbZwei: "", rabattSatz: "" }])}>
          Regel hinzufügen
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={busy}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Speichern
        </Button>
        <Button type="button" variant="outline" onClick={() => setForm(Object.fromEntries(FELDER.map((f) => [f.key, zahlText(defaults[f.key])])))}>
          Standardwerte einsetzen
        </Button>
      </div>
    </form>
  );
}

const zahl = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 });

/**
 * Kurzfassung des Kostenmodells: die Grenzwerte, nach denen der Tagesreport die Ampel stellt.
 * Das volle Formular öffnet erst auf Anforderung.
 */
export function KostenmodellUebersicht({ settings }: { settings: TagesreportSettings }) {
  const eur = new Intl.NumberFormat("de-DE", { style: "currency", currency: settings.waehrung || "EUR" });
  const geld = (v: number | null | undefined) => (v === null || v === undefined ? "nicht gesetzt" : eur.format(v));
  const werte: Array<[string, string]> = [
    ["Break-even-CPA", geld(settings.cpaBreakEven)],
    ["CPA skalieren unter", geld(settings.cpaSkalieren)],
    ["CPA halten bis", geld(settings.cpaHalten)],
    ["Break-even-ROAS", settings.breakEvenRoas === null ? "nicht gesetzt" : zahl.format(settings.breakEvenRoas)],
    ["Stop-Loss ohne Kauf", settings.stopLossSpend === null ? "aus" : eur.format(settings.stopLossSpend)],
  ];
  const kosten = `Versand ${eur.format(settings.versandJeBestellung)} je Bestellung, Verpackung ${eur.format(settings.pickpackJePaket)} je Paket und ${eur.format(settings.pickpackJeArtikel)} je Artikel, Zahlungsgebühr ${zahl.format(settings.gebuehrSatz * 100)} % plus ${eur.format(settings.gebuehrFix)}.`;
  const regeln = settings.upsellRegeln ?? [];
  const upsell = regeln.length
    ? `Upsell-Regeln: ${regeln.map((r) => `${r.titelMuster} (${r.preis !== undefined ? eur.format(r.preis) : ""}${r.jeStueckAbZwei !== undefined ? `, ab 2 je ${eur.format(r.jeStueckAbZwei)}` : ""}${r.rabattSatz !== undefined ? `${zahl.format(r.rabattSatz * 100)} % Rabatt` : ""})`).join(", ")}.`
    : "Keine Upsell-Regeln hinterlegt.";
  return (
    <div className="@container space-y-3">
      <dl className="grid grid-cols-2 gap-x-8 gap-y-3 @lg:grid-cols-3 @3xl:grid-cols-5">
        {werte.map(([l, w]) => (
          <div key={l} className="min-w-0">
            <dt className="text-[12px] text-slate-500">{l}</dt>
            <dd className="mt-0.5 text-[15px] font-semibold tabular-nums text-slate-900">{w}</dd>
          </div>
        ))}
      </dl>
      <p className="text-[12px] text-slate-500">{kosten}</p>
      <p className="text-[12px] text-slate-500">
        {upsell} Zeitzone {settings.zeitzone || "aus Shopify oder Werbekonto"}, Währung {settings.waehrung || "aus Shopify"}, Pixel-Wertbasis {settings.metaWertBasis ?? "auto"}.
      </p>
    </div>
  );
}
