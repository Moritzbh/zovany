"use client";

/**
 * BRAND-EINSTELLUNGEN der aktiven Brand: der eine Ort für alles, was zur Brand gehört.
 * Frage der Seite: „Ist die Brand vollständig angeschlossen, und was fehlt noch?“
 * Oben die Antwort (Stand der Verbindungen, nächster Schritt im Seitenkopf), darunter die Verbindungen als Zeilen,
 * dann Kostenmodell, Markenprofil, Stammdaten und Gefahrenzone, jeweils kurz gefasst und erst auf Anforderung bearbeitbar.
 * Meta- und Shopify-Rückwege landen hier (über /api/aktive-brand), mit ?meta= bzw. ?shopify=.
 */

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Abschnitt, Hinweis } from "@/components/app/baukasten";
import { useAktiveBrand } from "@/components/layout/brand-provider";
import { KeineBrand } from "@/components/layout/keine-brand";
import { SeitenKopf } from "@/components/layout/seiten-kopf";
import { MarkenprofilCard } from "@/components/clients/client-anschluss";
import { useVerbindungen } from "@/components/brand/use-verbindungen";
import { VerbindungenListe } from "@/components/brand/verbindungen-liste";
import { VerbindungsAntwort } from "@/components/brand/verbindungs-antwort";
import { naechsterSchritt, stand, type Schluessel } from "@/components/brand/stand";
import { KostenmodellForm, KostenmodellUebersicht } from "@/components/brand/kostenmodell-form";
import { BrandLoeschen, StammdatenForm } from "@/components/brand/stammdaten-form";
import { MarktAbschnitt } from "@/components/brand/markt-abschnitt";
import { ZugriffAbschnitt } from "@/components/brand/zugriff-abschnitt";
import type { BrandKurz } from "@/lib/aktive-brand";

function Umschalter({ offen, onClick, label }: { offen: boolean; onClick: () => void; label: string }) {
  return (
    <Button type="button" variant="ghost" size="sm" onClick={onClick} aria-expanded={offen}>
      {offen ? "Schließen" : label}
    </Button>
  );
}

function StammdatenKurz({ brand }: { brand: BrandKurz }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      {brand.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={brand.logoUrl} alt="" className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 bg-white object-contain" />
      ) : (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-dashed border-slate-300 text-[11px] text-slate-400">Logo</div>
      )}
      <div className="min-w-0">
        <div className="truncate text-[14px] font-semibold text-slate-900">{brand.name}</div>
        <div className="truncate text-[13px] text-slate-500">{brand.website || "keine Website hinterlegt"}</div>
      </div>
    </div>
  );
}

function BrandEinstellungen({ brand }: { brand: BrandKurz }) {
  const params = useSearchParams();
  const v = useVerbindungen(brand.id, { mitPosthog: true });
  const start = params.get("start") === "1";
  const metaRueckweg = params.get("meta");
  const shopifyRueckweg = params.get("shopify");
  const gemeldet = useRef(false);
  const [offen, setOffen] = useState<Schluessel | null>(metaRueckweg ? "meta" : shopifyRueckweg ? "shopify" : null);
  const [kostenOffen, setKostenOffen] = useState(false);
  const [stammOffen, setStammOffen] = useState(false);

  // Rückmeldung nach der Shopify-Installation (Callback leitet mit ?shopify=ok|fehler hierher)
  useEffect(() => {
    if (!shopifyRueckweg || gemeldet.current) return;
    gemeldet.current = true;
    const detail = params.get("detail");
    if (shopifyRueckweg === "ok") toast.success(`Shopify verbunden${detail ? ` (${detail})` : ""}`);
    else toast.error(`Shopify-Installation fehlgeschlagen${detail ? `: ${detail}` : ""}`);
    const url = new URL(window.location.href);
    url.searchParams.delete("shopify");
    url.searchParams.delete("detail");
    window.history.replaceState({}, "", url.toString());
  }, [shopifyRueckweg, params]);

  const { geladen, neuLaden } = v;
  const eintraege = useMemo(
    () => stand({ meta: v.meta, shopify: v.shopify, venon: v.venon, sellerboard: v.sellerboard, klaviyo: v.klaviyo, posthog: v.posthog, slack: v.slack }, geladen),
    [v.meta, v.shopify, v.venon, v.sellerboard, v.klaviyo, v.posthog, v.slack, geladen],
  );
  const schritt = geladen ? naechsterSchritt(eintraege) : null;

  /** Zeile öffnen und ins Bild holen (nächster Schritt, Verweise aus den Abschnitten) */
  const oeffne = useCallback((k: Schluessel) => {
    setOffen(k);
    requestAnimationFrame(() => {
      const ruhig = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      document.getElementById(`verbindung-${k}`)?.scrollIntoView({ behavior: ruhig ? "auto" : "smooth", block: "start" });
    });
  }, []);

  return (
    <div>
      <SeitenKopf
        titel="Brand-Einstellungen"
        text={`Verbindungen, Kostenmodell und Stammdaten von ${brand.name}.`}
        aktionen={schritt ? <Button onClick={() => oeffne(schritt.schluessel)}>{schritt.knopf}</Button> : undefined}
      />

      <VerbindungsAntwort eintraege={eintraege} geladen={geladen} start={start} onNeuPruefen={() => void neuLaden()} />

      <div className="mt-10 space-y-10">
        <Abschnitt id="verbindungen" titel="Verbindungen" text="Klick auf eine Zeile zum Verbinden, Importieren oder Trennen.">
          <VerbindungenListe
            clientId={brand.id}
            kunde={brand.name}
            v={v}
            eintraege={eintraege}
            geladen={geladen}
            neuLaden={() => void neuLaden()}
            offen={offen}
            setOffen={setOffen}
          />
        </Abschnitt>

        <Abschnitt id="zugriff" titel="Zugriff" text="Wer an dieser Brand mitarbeitet. Jede Person arbeitet mit dem eigenen Konto, Kommentare, Bewertungen und Planänderungen tragen ihren Namen.">
          <ZugriffAbschnitt clientId={brand.id} />
        </Abschnitt>

        <Abschnitt
          id="kostenmodell"
          titel="Kostenmodell und Grenzwerte"
          text="Macht aus Venons Deckungsbeitrag einen konservativen DB1 und stellt die Ampel im Tagesreport."
          aktionen={v.venon?.connected ? <Umschalter offen={kostenOffen} onClick={() => setKostenOffen((o) => !o)} label="Bearbeiten" /> : undefined}
        >
          {!geladen ? (
            <p className="text-[13px] text-slate-400">Lade …</p>
          ) : v.venon?.connected ? (
            kostenOffen ? (
              <KostenmodellForm
                key={brand.id}
                clientId={brand.id}
                settings={v.venon.settings}
                defaults={v.venon.defaults}
                shopHandle={v.venon.connection?.shopHandle || ""}
                onSaved={() => {
                  setKostenOffen(false);
                  void neuLaden();
                }}
              />
            ) : (
              <KostenmodellUebersicht settings={v.venon.settings} />
            )
          ) : (
            <Hinweis>
              Das Kostenmodell hängt an der Venon-Verbindung.{" "}
              <button type="button" onClick={() => oeffne("venon")} className="font-medium text-slate-700 underline-offset-2 hover:underline">
                Venon verbinden
              </button>
            </Hinweis>
          )}
        </Abschnitt>

        <Abschnitt
          id="markenprofil"
          titel="Markenprofil"
          text="Claude liest Katalog, Bestseller und Anzeigen und leitet Nische, Avatar, Angebote, Angles und Hooks ab. Grundlage für Morgenbrief und Vorschläge."
        >
          <MarkenprofilCard clientId={brand.id} ohneRahmen />
        </Abschnitt>

        <Abschnitt id="markt" titel="Markt" text="In welche Länder die Brand verkauft. Danach richtet sich der Event-Kalender.">
          <MarktAbschnitt key={brand.id} clientId={brand.id} />
        </Abschnitt>

        <Abschnitt
          id="stammdaten"
          titel="Stammdaten"
          text="Name, Website und Logo, so wie sie im Brand-Switcher und in Berichten erscheinen."
          aktionen={<Umschalter offen={stammOffen} onClick={() => setStammOffen((o) => !o)} label="Bearbeiten" />}
        >
          {stammOffen ? <StammdatenForm key={brand.id} brand={brand} /> : <StammdatenKurz brand={brand} />}
        </Abschnitt>

        <Abschnitt
          id="gefahrenzone"
          titel="Gefahrenzone"
          text="Löscht die Brand mit allen Verbindungen, importierten Daten und Reports. Das lässt sich nicht rückgängig machen. Werbekonten und Shop selbst bleiben unberührt."
        >
          <BrandLoeschen key={brand.id} brand={brand} />
        </Abschnitt>
      </div>
    </div>
  );
}

/** Für Gäste (Brand einer anderen Agentur freigegeben): nur der Zugriff; Verbindungen und Einstellungen verwaltet die Agentur */
function GastEinstellungen({ brand }: { brand: BrandKurz }) {
  return (
    <div>
      <SeitenKopf titel="Brand-Einstellungen" text={`${brand.name} ist für dich freigegeben von ${brand.geteilt?.agentur ?? "einer anderen Agentur"}.`} />
      <Hinweis>
        {brand.geteilt?.rolle === "ansehen" ? "Du kannst diese Brand ansehen, aber nichts ändern." : "Du kannst an dieser Brand mitarbeiten: Kampagnen-Board, Freigaben, Kommentare, Bewertungen."} Verbindungen, Kostenmodell und Stammdaten verwaltet {brand.geteilt?.agentur ?? "die Agentur"}.
      </Hinweis>
      <div className="mt-10">
        <Abschnitt id="zugriff" titel="Zugriff" text="Wer an dieser Brand mitarbeitet.">
          <ZugriffAbschnitt clientId={brand.id} />
        </Abschnitt>
      </div>
    </div>
  );
}

function BrandSeite() {
  const { brand } = useAktiveBrand();
  if (!brand) return <KeineBrand titel="Brand-Einstellungen" />;
  if (brand.geteilt) return <GastEinstellungen key={brand.id} brand={brand} />;
  return <BrandEinstellungen key={brand.id} brand={brand} />;
}

export default function BrandPage() {
  return (
    <Suspense fallback={<div className="text-[13px] text-slate-400">Lade …</div>}>
      <BrandSeite />
    </Suspense>
  );
}
