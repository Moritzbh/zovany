import type { Plan } from "@/hooks/use-onboarding-progress";
import { ALTE_OBERFLAECHE, CLIENT_PORTAL_ENABLED } from "@/config/features";

/** Startseite der App: früher das Dashboard, seit dem Brand-Fokus der Tagesreport. */
export const START_PFAD = ALTE_OBERFLAECHE ? "/dashboard" : "/tagesreport";

/**
 * Touren, die zur aktuellen Oberfläche passen. Die Kunden-, Brain- und Creatives-Touren
 * gehören zur alten Agentur-Oberfläche; ihre Seiten und Ziel-Elemente gibt es ohne
 * ALTE_OBERFLAECHE nicht, also feuern sie dort auch nicht.
 */
export const ALTE_TOUREN: TourId[] = ["client-wizard-intro", "client-detail-intro", "brain-intro", "creatives-intro"];
export function tourVerfuegbar(id: TourId): boolean {
  return ALTE_OBERFLAECHE || !ALTE_TOUREN.includes(id);
}

export type TourId =
  | "dashboard-welcome"
  | "ai-panel-skills"
  | "client-wizard-intro"
  | "client-detail-intro"
  | "brain-intro"
  | "creatives-intro";

export type TourStep = {
  // CSS selector OR data-attribute target. Use stable data-tour="..." attributes.
  element?: string;
  title: string;
  description: string;
  // Position relative to element. driver.js calls this "side"
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  // If true, a step is shown as a centered modal (no element highlight)
  center?: boolean;
};

export type TourMatchContext = {
  pathname: string;
  search: URLSearchParams;
};

export type TourDefinition = {
  id: TourId;
  // The pathname (prefix-match) on which this tour auto-fires
  pathname: string;
  // Plan-aware step generator. Returns null when the tour should not run for this plan.
  steps: (plan: Plan) => TourStep[] | null;
  // Whether the tour fires automatically once on first visit. If false, must be triggered manually.
  autoFire: boolean;
  // Optional extra check on top of pathname matching. Use this to disambiguate
  // tours that share a pathname (e.g. /clients/[id]?tab=creatives vs. default).
  condition?: (ctx: TourMatchContext) => boolean;
};

const isDemoPlan = (plan: Plan) => plan === "DEMO";

export const TOURS: Record<TourId, TourDefinition> = {
  /* ─────────────────────────────────────────────────────────────────
   * 1) Welcome-Tour — Outcome: "Ich verstehe, was Zovany für mich tut
   *    und woran ich mich orientiere."
   *
   *    Diese Tour ersetzt das alte Sidebar-Tour-Listing. Sie verkauft
   *    den Workflow, nicht die UI. Setup-Checkliste + AI-Co-Pilot sind
   *    die zwei persistenten Hilfsmittel, alles andere läuft kontextuell.
   * ───────────────────────────────────────────────────────────────── */
  "dashboard-welcome": {
    id: "dashboard-welcome",
    pathname: START_PFAD,
    autoFire: true,
    steps: (plan) => [
      // 1 — Outcome-Versprechen (was du gleich erreichst)
      {
        center: true,
        title: "Willkommen bei Zovany 👋",
        description: !ALTE_OBERFLAECHE
          ? "30 Sekunden Orientierung. Danach legst du deine Brand an, verbindest Meta und Shopify und siehst jeden Morgen, was deine Anzeigen wirklich verdienen."
          : isDemoPlan(plan)
          ? "30 Sekunden Orientierung. Danach legst du deinen ersten Kunden an und siehst, ob das Tool für deine Agentur funktioniert."
          : "30 Sekunden Orientierung. Danach legst du deinen ersten Kunden an und die KI-Pipeline läuft.",
      },
      // 2 — Was Zovany WIRKLICH tut (Mental Model, kein Feature-List)
      {
        center: true,
        title: "Wofür Zovany gebaut ist",
        description: !ALTE_OBERFLAECHE
          ? "Zovany arbeitet immer auf <strong>einer Brand</strong>, die du oben links wählst. Tagesreport, Profitabilität, Historie und Kampagnen-Board zeigen dir, welche Anzeigen Geld verdienen und welche nicht. Mehrere Brands? Einfach oben umschalten."
          : "Du hast Kunden mit Meta-Ads. Statt Tool-Stack: <strong>eine Plattform</strong>, die Marken analysiert, Strategien schreibt, Creatives generiert, Kampagnen ausspielt und mit jedem Kunden lernt. Pro Kunde ein eigenes Brain — getrennt, mitlernend, wiederverwendbar.",
      },
      // 3 — Setup-Checkliste als roter Faden
      {
        element: '[data-tour="checklist-trigger"]',
        title: "Dein roter Faden",
        description: !ALTE_OBERFLAECHE
          ? "Folge der Checkliste rechts unten: <strong>Brand anlegen, Meta verbinden, Shopify verbinden.</strong> Etwa <strong>5 Minuten</strong>. Persistent, jederzeit reduzierbar."
          : isDemoPlan(plan)
          ? "Folge der Checkliste rechts unten. Sie führt dich Schritt für Schritt zum ersten approved Creative — etwa <strong>10 Minuten</strong>. Persistent, jederzeit reduzierbar."
          : "Folge der Checkliste rechts unten. Sie führt dich zum ersten Live-Creative für deinen Kunden — etwa <strong>15 Minuten</strong>. Persistent, jederzeit reduzierbar.",
        side: "left",
        align: "end",
      },
      // 4 — KI-Co-Pilot als Sidekick (kein eigener Bereich, sondern überall)
      {
        element: '[data-tour="ai-panel-trigger"]',
        title: "Dein KI-Co-Pilot, überall dabei",
        description: !ALTE_OBERFLAECHE
          ? "Der Co-Pilot unten rechts kennt die aktive Brand. Zahlen erklären, Hooks variieren, Briefings schreiben. Eine Frage entfernt."
          : "Egal wo du bist — der Co-Pilot unten rechts kennt den aktiven Kunden. Briefing schreiben, Reports erklären, Hooks variieren, Brain-Aktionen vorschlagen. Eine Frage entfernt.",
        side: "left",
        align: "end",
      },
      // 5 — Pilot-Mentalität: Feedback ist Teil des Deals
      {
        element: '[data-tour="header-feedback"]',
        title: "Du baust mit",
        description: isDemoPlan(plan)
          ? "Du bist Pilot-Agentur. Jeder Klick auf Feedback geht direkt an das Zovany-Team. Wenn etwas hakt, ungerecht ist oder fehlt — sag's. Das ist der ganze Sinn dieser Phase."
          : "Feedback geht direkt zu uns. Wenn etwas hakt, fehlt oder besser sein könnte — sag's. So verdienen wir uns deine Empfehlung.",
        side: "bottom",
        align: "end",
      },
    ],
  },

  /* ─────────────────────────────────────────────────────────────────
   * 2) AI-Co-Pilot-Tour — Outcome: "Ich weiß, wann der Co-Pilot mir
   *    Zeit spart und wann nicht."
   *
   *    Manueller Trigger über Help-Menu. Kein Auto-Fire — der User
   *    holt sich diese Tour, wenn er den Co-Pilot wirklich verstehen
   *    will.
   * ───────────────────────────────────────────────────────────────── */
  "ai-panel-skills": {
    id: "ai-panel-skills",
    pathname: START_PFAD,
    autoFire: false,
    steps: () => [
      // 1 — Outcome-Versprechen
      {
        center: true,
        title: "Wann der Co-Pilot dir Stunden spart",
        description:
          "Statt Briefing in Word zu tippen, Report zu copy-pasten oder Hooks im Kopf zu durchdenken: 1 Frage, sofortige Antwort — mit dem aktiven Kunden als Kontext.",
      },
      // 2 — Wo er sitzt
      {
        element: '[data-tour="ai-panel-trigger"]',
        title: "Immer eine Frage entfernt",
        description:
          "Der lila Button bleibt unten rechts — egal auf welcher Surface du bist. Wechselst du den Kunden, wechselt der Kontext mit. Keine Copy-Paste-Akrobatik.",
        side: "left",
        align: "end",
      },
      // 3 — Was er weiß (und was nicht)
      {
        center: true,
        title: "Was er sieht — und was er NICHT sieht",
        description:
          "<strong>Sieht:</strong> Brand-Profil, Styleguide, aktive Strategien, Kampagnen-Performance des aktiven Kunden.<br/><br/><strong>Sieht nicht:</strong> Daten anderer Kunden, Daten anderer Agenturen. Tenant-Isolation hart, niemals weich.",
      },
      // 4 — Konkrete Use-Cases (Outcome statt Feature)
      {
        center: true,
        title: "Wofür du ihn konkret nutzt",
        description: [
          '🎯  <strong>&bdquo;Schreib mir 3 Hook-Varianten für TikTok-MOFU&ldquo;</strong>',
          '📊  <strong>&bdquo;Erklär mir den ROAS-Drop in dieser Woche&ldquo;</strong>',
          '✍️  <strong>&bdquo;Bau ein Creative-Briefing aus der Strategie&ldquo;</strong>',
          '💡  <strong>&bdquo;Was hat das Brain in den letzten 24h entschieden?&ldquo;</strong>',
        ].join("<br/>"),
      },
    ],
  },

  /* ─────────────────────────────────────────────────────────────────
   * 3) Client-Wizard-Tour — Outcome: "Ich weiß, was ich gleich
   *    eingebe und was die KI für mich daraus macht."
   *
   *    Bewusst kurz (2 Steps): der Wizard selbst ist self-explanatory.
   *    Hier setzen wir nur Erwartungen, was am Ende rauskommt.
   * ───────────────────────────────────────────────────────────────── */
  "client-wizard-intro": {
    id: "client-wizard-intro",
    pathname: "/clients/new",
    autoFire: ALTE_OBERFLAECHE,
    steps: (plan) => [
      // 1 — Outcome-Versprechen
      {
        center: true,
        title: isDemoPlan(plan) ? "5 Minuten — und dieser Kunde ist im System" : "Wenige Minuten — und die KI legt für diesen Kunden los",
        description: isDemoPlan(plan)
          ? "Im Demo trägst du Brand, Zielgruppe und Tonalität <strong>selbst ein</strong> — das macht sonst Manus AI für dich. Du sparst dir trotzdem das Tool-Hopping: alles in einem Wizard."
          : "Die KI <strong>analysiert Website, Wettbewerber und Brand-Dokumente automatisch</strong>. Du brauchst nur die Basics — Branche, Budget, Ziele. Den Rest erledigt Manus AI im Hintergrund.",
      },
      // 2 — Wizard-Logik
      {
        element: '[data-tour="wizard-stepper"]',
        title: CLIENT_PORTAL_ENABLED ? "5 Schritte, jederzeit reversibel" : "4 Schritte, jederzeit reversibel",
        description:
          (CLIENT_PORTAL_ENABLED ? "<strong>Basis → Kontext → Analyse → Meta → Portal.</strong>" : "<strong>Basis → Kontext → Analyse → Meta.</strong>") +
          " Zurückspringen ohne Datenverlust. Wenn du zwischendurch abbrichst, findest du diesen Kunden später als &bdquo;Entwurf&ldquo; wieder.",
        side: "bottom",
        align: "center",
      },
    ],
  },

  /* ─────────────────────────────────────────────────────────────────
   * 4) Client-Detail-Tour — Outcome: "Ich verstehe den Workflow für
   *    diesen Kunden und weiß, woran das System gerade arbeitet."
   *
   *    Statt Tab-für-Tab-Listing: Workflow-Logik + aktueller Stand +
   *    wie das Brain mitliest. Spotlight auf Phase-Sidebar, nicht auf
   *    einzelne Tabs (das war Feature-Schau, nicht Workflow-Verständnis).
   * ───────────────────────────────────────────────────────────────── */
  "client-detail-intro": {
    id: "client-detail-intro",
    pathname: "/clients/",
    autoFire: ALTE_OBERFLAECHE,
    condition: ({ pathname, search }) => {
      if (pathname === "/clients/new") return false;
      const tab = search.get("tab");
      return !tab || tab === "analyse";
    },
    steps: () => [
      // 1 — Outcome-Versprechen
      {
        center: true,
        title: "Der Kunden-Workspace — dein Cockpit pro Kunde",
        description:
          "Jeder Kunde durchläuft einen klaren Workflow: <strong>Analyse → Strategie → Creatives → Kampagnen → Kalender → Auswertung.</strong> Ich zeig dir, wie du dich orientierst und wo du gerade stehst.",
      },
      // 2 — Workflow-Logik (Phase-Sidebar)
      {
        element: '[data-tour="client-tabs"]',
        title: "Der Workflow von oben nach unten",
        description:
          "Die linke Sidebar ist <strong>kein Menü</strong> — sie ist der Workflow. Jede Phase baut auf der vorherigen auf: ohne Analyse keine sinnvolle Strategie, ohne Strategie keine zielgerichteten Creatives. Die KI generiert vor, du kuratierst und gibst frei.",
        side: "right",
        align: "start",
      },
      // 3 — Wo du gerade stehst (active phase)
      {
        element: '[data-tour="client-tab-analyse"]',
        title: "Wo dieser Kunde gerade steht",
        description:
          "Der orange markierte Schritt = aktuelle Phase. <strong>Du wirst automatisch nach vorn gezogen</strong>, sobald die KI fertig ist. Manuell zurückspringen kannst du jederzeit, ohne dass etwas verloren geht.",
        side: "right",
        align: "start",
      },
      // 4 — Was die einzelnen Phasen produzieren (Outcome, nicht Feature)
      {
        element: '[data-tour="client-tab-creatives"]',
        title: "Was jede Phase produziert",
        description:
          "🔍 <strong>Analyse</strong>: Brand-Story, Wettbewerb, Trends.<br/>🎯 <strong>Strategie</strong>: Zielgruppe, Funnel, KPIs.<br/>🎨 <strong>Creatives</strong>: KI-generierte Ad-Visuals + Copy.<br/>🚀 <strong>Kampagnen</strong>: Live auf Meta mit Brain-Optimierung.<br/>📅 <strong>Kalender</strong>: Wann läuft was.<br/>📊 <strong>Auswertung</strong>: ROAS + Brain-Entscheidungen mit Begründung.",
        side: "right",
        align: "start",
      },
      // 5 — Cross-cutting: das Brain im Hintergrund
      {
        center: true,
        title: "Das Brain liest in jeder Phase mit",
        description:
          "Egal wo du bist — das Brain für <strong>diesen</strong> Kunden lernt mit jedem Schritt. Brand-Daten, Creative-Performance, Audience-Insights fließen in einer isolierten Memory zusammen. Wechselst du den Kunden, wechselt das Brain — niemals Daten-Vermischung.",
      },
    ],
  },

  /* ─────────────────────────────────────────────────────────────────
   * 5) Brain-Tour — Outcome: "Ich verstehe, was das Brain für mich
   *    optimiert und wie viel Kontrolle ich behalte."
   *
   *    Hier verkaufen wir die zentrale Differenzierung von Zovany:
   *    pro-Kunde-Brain mit konfigurierbarer Autonomie + Audit-Trail.
   * ───────────────────────────────────────────────────────────────── */
  "brain-intro": {
    id: "brain-intro",
    pathname: "/brain",
    autoFire: ALTE_OBERFLAECHE,
    steps: (plan) => [
      // 1 — Outcome-Versprechen
      {
        center: true,
        title: "Was das Brain für dich übernimmt",
        description: isDemoPlan(plan)
          ? "Schwache Ads pausieren · starke skalieren · neue Hooks vorschlagen, wenn Fatigue kommt. Im Demo siehst du <strong>Vorschläge mit Begründung</strong> — du genehmigst, das Brain führt aus."
          : "Schwache Ads pausieren · starke skalieren · Hook-Müdigkeit erkennen · Budget-Shifts vorschlagen oder direkt durchführen. Du wählst pro Risiko-Level, wie viel Autonomie du gibst.",
      },
      // 2 — Pro-Kunde-Brain (Differenzierung)
      {
        element: '[data-tour="brain-client-selector"]',
        title: "Pro Kunde ein eigenes Brain",
        description:
          "Jeder Kunde hat seine eigene Lernkurve, eigene Decision-Historie, eigene Memory. Das Brain einer Beauty-Marke wird nicht versuchen, B2B-SaaS-Hooks vorzuschlagen — und umgekehrt.",
        side: "left",
        align: "end",
      },
      // 3 — Autonomie-Kontrolle (Trust-Faktor)
      {
        element: '[data-tour="brain-autonomy"]',
        title: "Du behältst die Kontrolle",
        description: isDemoPlan(plan)
          ? "Demo-Modus: <strong>Manuell only.</strong> Jede Aktion braucht deine Freigabe. So baust du Vertrauen auf, bevor du Autonomie freischaltest."
          : "<strong>Manuell</strong> (alles freigeben) · <strong>Halbautonom</strong> (Vorschläge) · <strong>Vollautonom</strong> (Brain handelt selbst). Pro Risiko-Level einzeln einstellbar — Pause-Aktionen kannst du autonomisieren, Budget-Erhöhungen behältst du selbst.",
        side: "bottom",
        align: "start",
      },
      // 4 — Approval-Queue mit Trust-Indikatoren
      {
        element: '[data-tour="brain-action-queue"]',
        title: "Vorschläge mit Begründung",
        description:
          "Jede Aktion kommt mit <strong>Reasoning · Risiko-Level · Confidence-Score</strong>. Beispiel: &bdquo;Pause Anzeige X — Confidence 0.91, Risiko low, Grund: ROAS 1.2 (Ziel &gt;2.0) seit 48h.&ldquo; Genehmigen → ausgeführt. Audit-Trail garantiert.",
        side: "top",
        align: "center",
      },
      // 5 — Decision-History (Compliance + Lernkurve)
      {
        element: '[data-tour="brain-decisions"]',
        title: "Volle Nachvollziehbarkeit",
        description:
          "Jede Brain-Entscheidung dokumentiert: <strong>was, warum, mit welchem Resultat</strong>. Compliance-tauglich, Audit-fertig. Plus: Du siehst, wo das Brain zuverlässig liegt und wo nicht — und steuerst die Autonomie entsprechend nach.",
        side: "top",
        align: "center",
      },
    ],
  },

  /* ─────────────────────────────────────────────────────────────────
   * 6) Creatives-Tour — outcome-orientiert, NICHT feature-orientiert.
   *
   *    Funktional sind hier 3 echte User-Jobs:
   *      a) KI-Generation (Beta Studio): Strategy → Brand-DNA → Angles →
   *         Briefs → Nano-Banana-Bilder → Review-Grid.
   *      b) Manueller Upload (Bibliothek): MetaAdPreview-Pflege +
   *         Format/Funnel-Tags + Datum.
   *      c) Approval-Loop: Zur Freigabe schicken → Kunde sieht Creative
   *         im White-Label-Portal → approve oder Änderungen anfordern.
   *
   *    Die Tour ist 6 Steps mit klaren Outcomes pro Step. Kein Step
   *    pro Sub-Tab, kein Phasen-Listing, eine Lifecycle.
   * ───────────────────────────────────────────────────────────────── */
  "creatives-intro": {
    id: "creatives-intro",
    pathname: "/clients/",
    autoFire: ALTE_OBERFLAECHE,
    condition: ({ pathname, search }) => {
      if (pathname === "/clients/new") return false;
      return search.get("tab") === "creatives";
    },
    steps: (plan) => [
      // Step 1 — Outcome-Versprechen (kein Feature, kein UI)
      {
        center: true,
        title: "Vom Briefing zum approved Creative — in ~2 Minuten",
        description:
          isDemoPlan(plan)
            ? "Ich zeig dir den Flow: Du gibst ein Briefing oder ein Asset, " + (CLIENT_PORTAL_ENABLED ? "der Kunde gibt frei" : "du gibst frei") + ", du publizierst auf Meta. Im Demo testest du den Workflow mit deinen eigenen Keys — danach weißt du, ob es für dich passt."
            : "Ich zeig dir den Flow: Du gibst ein Briefing oder ein Asset, " + (CLIENT_PORTAL_ENABLED ? "der Kunde gibt frei" : "du gibst frei") + ", du publizierst auf Meta. 90 Sekunden, dann startest du.",
      },
      // Step 2 — Path-Disambiguation (bewusste Wahl, keine Verzweigung im Hintergrund)
      {
        center: true,
        title: "Zwei Wege — du entscheidest pro Creative",
        description:
          "🤖  <strong>KI baut für dich</strong> — wenn du ein Briefing hast, aber kein Asset. Beta Studio nimmt deine Strategie und produziert Brand-DNA, Texte und Bilder.<br/><br/>📦  <strong>Du bringst dein Asset</strong> — wenn der Kunde fertige Visuals liefert. Bibliothek-Upload mit Format-Tags und Funnel-Stage.<br/><br/>Beide Wege landen im selben Workflow — du kannst sie kombinieren.",
      },
      // Step 3 — Action: wo du wählst (Spotlight auf Sub-Tabs)
      {
        element: '[data-tour="creatives-sub-tabs"]',
        title: "Hier wählst du den Weg",
        description:
          "<strong>Beta Studio</strong> braucht eine fertige Strategie für diesen Kunden — sonst ist der Tab leer. <strong>Bibliothek</strong> funktioniert sofort, auch ohne Strategie. Übersicht und Vorschläge zeigen dir den Status & Lücken.",
        side: "bottom",
        align: "start",
      },
      // Step 4 — Show, don't tell: was im Hintergrund passiert wenn KI läuft
      {
        center: true,
        title: "Wenn KI baut — was im Hintergrund passiert",
        description:
          "🧬  <strong>Brand-DNA</strong> · 🎯  <strong>Angles</strong> · ✍️  <strong>Briefs</strong> · 🖼️  <strong>Bilder</strong> · ✅  <strong>Review</strong><br/><br/>Du klickst Generate, das System läuft 90 Sek bis 5 Min (Bilder dauern am längsten — Nano Banana rendert asynchron mit Live-Status). Am Ende landest du im Review-Grid und prüfst Karte für Karte.",
      },
      // Step 5 — Lifecycle erklärt am realen UI-Element (kontextuell, nicht zentral)
      {
        element: '[data-tour="creatives-kpis"]',
        title: CLIENT_PORTAL_ENABLED ? "Eine Lifecycle, vier Stationen" : "Eine Lifecycle, drei Stationen",
        description: CLIENT_PORTAL_ENABLED
          ? "<strong>Draft → Wartet auf Kunde → Approved → Live.</strong><br/><br/>Die Karten zeigen dir, wie viele Creatives gerade in welcher Station stehen. Wenn der Kunde Änderungen anfordert, wandert die Karte zurück zu Draft — und du siehst seinen Kommentar direkt am Creative."
          : "<strong>Draft → Approved → Live.</strong><br/><br/>Die Karten zeigen dir, wie viele Creatives gerade in welcher Station stehen.",
        side: "bottom",
        align: "center",
      },
      // Step 6 — Cross-System-Aha: was der Kunde sieht (nur mit Kundenportal)
      ...(CLIENT_PORTAL_ENABLED ? [{
        center: true,
        title: "Was dein Kunde sieht — White-Label, dein Branding",
        description:
          "Sobald du <em>Zur Freigabe senden</em> klickst, bekommt der Kunde einen Link auf <strong>dein Portal</strong> — mit deinem Logo, deinen Farben. Er sieht das Creative als echte Meta-Vorschau, kann kommentieren, freigeben oder Änderungen verlangen. Du siehst seine Reaktion live in der Approval-Queue.",
      }] : []),
    ],
  },
};

export function tourMatchesPath(tour: TourDefinition, pathname: string): boolean {
  return pathname === tour.pathname || pathname.startsWith(tour.pathname);
}
