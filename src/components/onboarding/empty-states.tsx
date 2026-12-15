"use client";

import {
  BarChart3,
  Brain,
  Megaphone,
  PlusCircle,
  Sparkles,
  Users,
  ArrowRight,
  KeyRound,
  PlayCircle,
} from "lucide-react";

import { EmptyState, type EmptyStateProps } from "@/components/ui/empty-state";
import { ALTE_OBERFLAECHE } from "@/config/features";

// Ziele je Oberfläche: alte Kunden-Tabs nur mit ALTE_OBERFLAECHE, sonst die Brand-Seiten
const NEUE_BRAND_HREF = ALTE_OBERFLAECHE ? "/clients/new" : "/brand/neu";
const NEUE_BRAND_LABEL = ALTE_OBERFLAECHE ? "Ersten Kunden anlegen" : "Brand anlegen";
function kundenTab(clientId: string, tab: string, neu: string): string {
  return ALTE_OBERFLAECHE ? `/clients/${clientId}?tab=${tab}` : neu;
}

type Surface = "clients" | "brain" | "creatives" | "campaigns" | "performance";

type SurfacePreset = Omit<EmptyStateProps, "icon"> & {
  icon: EmptyStateProps["icon"];
};

type Plan = "FREE" | "DEMO" | "STARTER" | "GROWTH" | "PROFESSIONAL" | "AGENCY";

function presetFor(surface: Surface, plan: Plan, clientId?: string): SurfacePreset {
  const isDemo = plan === "DEMO";

  switch (surface) {
    case "clients":
      return {
        icon: Users,
        title: "Lege deinen ersten Kunden an",
        description:
          "Jeder Kunde bekommt ein eigenes Brain — eine isolierte Lern-Memory, die Brand, Performance und Creatives über die Zeit versteht.",
        benefits: [
          "Brand, Zielgruppe und Tonalität an einem Ort",
          isDemo
            ? "Im Demo trägst du die Brand-Daten manuell ein"
            : "Automatische Marken- und Wettbewerbsanalyse via KI",
          "Anschließend startest du direkt mit Strategie & Creatives",
        ],
        primaryAction: {
          label: NEUE_BRAND_LABEL,
          href: NEUE_BRAND_HREF,
          icon: PlusCircle,
        },
        secondaryAction: {
          label: "So funktioniert's",
          href: "/docs",
          variant: "outline",
        },
      };

    case "brain":
      return {
        icon: Brain,
        title: "Hier wohnt das Kunden-Brain",
        description: isDemo
          ? "Im Demo schlägt das Brain dir Aktionen vor, du genehmigst sie manuell. Wähle einen Kunden aus, um seine Decision-Queue zu sehen."
          : "Das Brain analysiert Performance laufend und schlägt Optimierungen vor — von Budget-Shifts bis zur Kreativ-Pause. Wähle einen Kunden, um die Action-Queue zu öffnen.",
        benefits: [
          "Pro Kunde isoliertes Lerngedächtnis",
          "Aktionen mit Begründung, Risiko und Confidence",
          isDemo
            ? "Manuelle Genehmigung in der Demo — kein Auto-Pilot"
            : "Optional vollautonom oder im Genehmigungs-Modus",
        ],
        primaryAction: clientId
          ? {
              label: "Kunden-Brain öffnen",
              href: kundenTab(clientId, "auswertung", "/tagesreport"),
              icon: ArrowRight,
            }
          : {
              label: NEUE_BRAND_LABEL,
              href: NEUE_BRAND_HREF,
              icon: PlusCircle,
            },
      };

    case "creatives":
      return {
        icon: Sparkles,
        title: "Generiere dein erstes Creative",
        description:
          "Auf Basis von Brand-Profil und Zielgruppe schlägt die KI Hooks, Copy und Bild-Konzepte vor. Du wählst aus, optimierst und veröffentlichst.",
        benefits: [
          "AI-Bilder über Nano Banana, Copy über Gemini",
          "Mehrere Varianten pro Kampagnen-Hypothese",
          "Direkte Übergabe an Kampagnen & Meta-Deployment",
        ],
        primaryAction: clientId
          ? {
              label: "Creative-Flow öffnen",
              href: kundenTab(clientId, "creatives", "/kampagnen-board"),
              icon: PlayCircle,
            }
          : {
              label: NEUE_BRAND_LABEL,
              href: NEUE_BRAND_HREF,
              icon: PlusCircle,
            },
        hint: isDemo ? (
          <span>
            <strong className="text-slate-700">Demo-Hinweis:</strong> Du benötigst gültige API-Keys
            (Gemini/Vertex + Nano Banana). Falls noch nicht erledigt: in den{" "}
            <a className="font-medium text-indigo-600" href="/settings#api-keys">
              Einstellungen unter API-Keys
            </a>{" "}
            hinterlegen.
          </span>
        ) : undefined,
      };

    case "campaigns":
      return {
        icon: Megaphone,
        title: "Starte deine erste Kampagne",
        description:
          "Wenn deine Creatives bereit sind, baust du hier die Kampagnenstruktur, Audiences und Budgets — bis zur Veröffentlichung auf Meta.",
        benefits: [
          "Strukturierte Kampagnen-Tags (Test / Skalierung / Always-On)",
          "Brain überwacht Performance & schlägt Optimierungen vor",
          "Direkte Anbindung an deinen Meta Business Account",
        ],
        primaryAction: clientId
          ? {
              label: "Kampagne erstellen",
              href: kundenTab(clientId, "kampagnen", "/kampagnen-board"),
              icon: PlusCircle,
            }
          : {
              label: NEUE_BRAND_LABEL,
              href: NEUE_BRAND_HREF,
              icon: PlusCircle,
            },
        secondaryAction: {
          label: "Meta verbinden",
          href: ALTE_OBERFLAECHE ? "/settings" : "/brand",
          icon: KeyRound,
          variant: "outline",
        },
      };

    case "performance":
      return {
        icon: BarChart3,
        title: "Noch keine Performance-Daten",
        description:
          "Sobald deine erste Kampagne live ist, siehst du hier ROAS, Spend, Frequency, Audience-Insights und die Entscheidungen, die das Brain trifft.",
        benefits: [
          "Tagesreport mit den wichtigsten Bewegungen",
          "Wochen-Insights mit klaren Empfehlungen",
          "Volle Decision-History — was, warum, mit welchem Resultat",
        ],
        primaryAction: clientId
          ? {
              label: "Kampagne starten",
              href: kundenTab(clientId, "kampagnen", "/kampagnen-board"),
              icon: PlayCircle,
            }
          : {
              label: NEUE_BRAND_LABEL,
              href: NEUE_BRAND_HREF,
              icon: PlusCircle,
            },
      };
  }
}

export function ZovanyEmptyState(props: {
  surface: Surface;
  plan?: Plan;
  clientId?: string;
  className?: string;
  surfaceVariant?: "card" | "plain";
}) {
  const preset = presetFor(props.surface, props.plan ?? "FREE", props.clientId);
  return (
    <EmptyState
      {...preset}
      surface={props.surfaceVariant ?? "card"}
      className={props.className}
    />
  );
}
