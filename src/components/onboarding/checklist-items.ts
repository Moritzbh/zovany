import type { OnboardingHints, Plan } from "@/hooks/use-onboarding-progress";
import { ALTE_OBERFLAECHE } from "@/config/features";

export type ChecklistItem = {
  id: string;
  label: string;
  description: string;
  href?: string;
  // Estimated time-to-complete (shown as a tiny chip)
  estimate?: string;
  // Whether the user can manually skip this (writes a checklist-skip feedback row)
  skippable?: boolean;
  // Display only on these plans. If omitted, shown on all plans.
  plans?: Plan[];
  // Item kind controls which icon family / accent we show
  kind: "setup" | "action" | "aha" | "loop";
  // Optional context hint shown when the item can't be deep-linked yet
  // (e.g. "Lege zuerst einen Kunden an — danach öffnet sich dieser Schritt
  //  direkt im Workspace.")
  blockedHint?: string;
};

/**
 * Build the user's checklist with deep-links populated from server hints.
 *
 * Items that depend on a client (e.g. Brand-Form, erstes Creative) only get
 * a working href once at least one client exists. Until then we surface a
 * `blockedHint` that explains the dependency, so the user understands why
 * the item is greyed out instead of clicking into the void.
 */
export function checklistItemsForPlan(
  plan: Plan,
  hints: OnboardingHints = { firstClientId: null },
): ChecklistItem[] {
  const isDemo = plan === "DEMO";
  const cid = hints.firstClientId;

  if (!ALTE_OBERFLAECHE) return brandChecklist(isDemo, cid);

  return [
    {
      id: "agency-branding",
      label: "Agentur-Branding einrichten",
      description: "Logo, Farben und Website hinterlegen.",
      href: "/settings",
      estimate: "2 Min",
      skippable: true,
      kind: "setup",
    },
    ...(isDemo
      ? [
          {
            id: "api-keys",
            label: "API-Keys hinterlegen",
            description: "Gemini/Vertex und Nano Banana — kostenlose Keys, Anleitung im Dialog.",
            href: "/settings#api-keys",
            estimate: "3 Min",
            skippable: false,
            kind: "setup" as const,
          },
        ]
      : []),
    {
      id: "first-client",
      label: "Ersten Kunden anlegen",
      description: "Brand, Zielgruppe und Ziele eintragen — der Workflow startet.",
      href: "/clients/new",
      estimate: "5 Min",
      skippable: false,
      kind: "action",
    },
    ...(isDemo
      ? [
          {
            id: "manual-brand-form",
            label: "Brand-Daten manuell eintragen",
            description:
              "Im Demo trägst du Brand-Story, Tonalität und Zielgruppe selbst ein — sonst macht das die KI.",
            // Deep-link directly into the Analyse-Tab where the form lives.
            href: cid ? `/clients/${cid}?tab=analyse` : undefined,
            blockedHint: cid
              ? undefined
              : "Lege zuerst einen Kunden an — die Form öffnet sich dann im Analyse-Tab.",
            estimate: "5 Min",
            skippable: false,
            kind: "action" as const,
          },
        ]
      : []),
    {
      id: "first-creative",
      label: "Erstes Creative generieren",
      description: "Lass die KI dein erstes Werbecreative bauen — der Aha-Moment.",
      // Deep-link to the Creatives-Tab of the first client.
      href: cid ? `/clients/${cid}?tab=creatives` : undefined,
      blockedHint: cid
        ? undefined
        : "Lege zuerst einen Kunden an — Creatives entstehen pro Kunde.",
      estimate: "2 Min",
      skippable: false,
      kind: "aha",
    },
    {
      id: "feedback-given",
      label: "Feedback geben",
      description:
        "Was war gut, was war frustrierend? Dein Feedback formt die nächsten Releases.",
      // Triggers the existing FeedbackButton via the ?openFeedback=1 URL flag.
      href: "/dashboard?openFeedback=1",
      estimate: "1 Min",
      skippable: false,
      kind: "loop",
    },
    isDemo
      ? {
          id: "demo-call-booked",
          label: "Demo-Call buchen (optional)",
          description: "15 Min mit dem Zovany-Team — Setup, Fragen, Wunschfeatures.",
          href: "https://example.com/termin",
          estimate: "15 Min",
          skippable: true,
          kind: "loop" as const,
        }
      : {
          id: "team-invited",
          label: "Team einladen (optional)",
          description: "Lade Kolleg:innen für gemeinsame Kunden-Workspaces ein.",
          href: "/settings",
          estimate: "1 Min",
          skippable: true,
          kind: "loop" as const,
        },
  ];
}

/**
 * Checkliste der Brand-Oberfläche: Brand anlegen, Meta verbinden, Shopify verbinden.
 * Meta und Shopify werden auf der Brand-Seite der aktiven Brand verbunden.
 */
function brandChecklist(isDemo: boolean, cid: string | null): ChecklistItem[] {
  const ohneBrand = cid ? undefined : "Lege zuerst eine Brand an. Danach verbindest du sie hier.";
  return [
    {
      id: "first-client",
      label: "Brand anlegen",
      description: "Name und Website eintragen. Alles in Zovany bezieht sich auf diese Brand.",
      href: "/brand/neu",
      estimate: "2 Min",
      skippable: false,
      kind: "action",
    },
    {
      id: "meta-connected",
      label: "Meta verbinden",
      description: "Werbekonto verknüpfen. Daraus entstehen Tagesreport, Historie und Kampagnen-Board.",
      href: cid ? "/brand" : undefined,
      blockedHint: ohneBrand,
      estimate: "2 Min",
      skippable: false,
      kind: "setup",
    },
    {
      id: "shopify-connected",
      label: "Shopify verbinden",
      description: "Shop verknüpfen, damit Umsatz, Marge und Profit aus echten Bestellungen kommen.",
      href: cid ? "/brand" : undefined,
      blockedHint: ohneBrand,
      estimate: "2 Min",
      skippable: true,
      kind: "setup",
    },
    {
      id: "feedback-given",
      label: "Feedback geben",
      description: "Was war gut, was war frustrierend? Dein Feedback formt die nächsten Releases.",
      href: "/tagesreport?openFeedback=1",
      estimate: "1 Min",
      skippable: false,
      kind: "loop",
    },
    isDemo
      ? {
          id: "demo-call-booked",
          label: "Demo-Call buchen (optional)",
          description: "15 Min mit dem Zovany-Team: Setup, Fragen, Wunschfeatures.",
          href: "https://example.com/termin",
          estimate: "15 Min",
          skippable: true,
          kind: "loop",
        }
      : {
          id: "team-invited",
          label: "Team einladen (optional)",
          description: "Lade Kolleg:innen ein, die mit dir an der Brand arbeiten.",
          href: "/settings",
          estimate: "1 Min",
          skippable: true,
          kind: "loop",
        },
  ];
}

export function isItemVisible(item: ChecklistItem, plan: Plan): boolean {
  if (!item.plans) return true;
  return item.plans.includes(plan);
}
