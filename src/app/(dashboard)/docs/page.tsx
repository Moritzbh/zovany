"use client";

import { useState } from "react";
import {
  BookOpen,
  Search,
  ChevronRight,
  Rocket,
  Users,
  Brain,
  Megaphone,
  Palette,
  BarChart3,
  Shield,
  Zap,
  Globe,
  Settings,
  CreditCard,
  Link2,
  Play,
  ArrowRight,
} from "lucide-react";
import { CLIENT_PORTAL_ENABLED } from "@/config/features";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface DocArticle {
  id: string;
  title: string;
  description: string;
  category: string;
  icon: React.ComponentType<{ className?: string }>;
  content: string[];
}

interface DocCategory {
  id: string;
  name: string;
  icon: React.ComponentType<{ className?: string }>;
  description: string;
  articles: DocArticle[];
}

// ---------------------------------------------------------------------------
// Documentation Data
// ---------------------------------------------------------------------------

const categories: DocCategory[] = [
  {
    id: "getting-started",
    name: "Erste Schritte",
    icon: Rocket,
    description: "Schnellstart und Grundlagen der Plattform",
    articles: [
      {
        id: "onboarding",
        title: "Onboarding abschließen",
        description: "So richtest du deine Agentur und den ersten Kunden ein.",
        category: "getting-started",
        icon: Play,
        content: [
          "Nach der Registrierung führt dich Zovany durch ein geführtes Onboarding. Hier legst du deine Agentur an, gibst grundlegende Informationen ein und kannst direkt deinen ersten Kunden anlegen.",
          "Im Onboarding wirst du außerdem aufgefordert, die Meta-Integration für deinen ersten Kunden zu verbinden — das ist die einzige externe Verbindung, die pro Kunde notwendig ist.",
          "Alle KI-Dienste (Gemini, Manus, Nano Banana) laufen zentral über Zovany. Du brauchst keine eigenen API-Keys.",
        ],
      },
      {
        id: "dashboard-overview",
        title: "Dashboard verstehen",
        description: "Übersicht über alle Bereiche und Kennzahlen.",
        category: "getting-started",
        icon: BarChart3,
        content: [
          "Das Agency Dashboard ist deine zentrale Schaltstelle. Hier siehst du auf einen Blick: aktive Kampagnen, Performance-Daten, Credit-Verbrauch und anstehende Aktionen.",
          "Oben rechts kannst du zwischen verschiedenen Kunden wechseln. Die Daten im Dashboard passen sich automatisch an den ausgewählten Kunden an.",
          "Im linken Menü findest du alle Bereiche: Kunden, Brain, Kampagnen, Auswertung und den Creative Hub.",
        ],
      },
      {
        id: "first-campaign",
        title: "Erste Kampagne erstellen",
        description: "Schritt für Schritt zur ersten Ad-Kampagne.",
        category: "getting-started",
        icon: Megaphone,
        content: [
          "1. Stelle sicher, dass der Kunde vollständig angelegt ist (Website-Analyse, Branding, Meta-Verbindung).",
          "2. Gehe in den Creative Hub und erstelle ein neues Creative-Paket. Zovany generiert automatisch Texte, Hooks und Visuals basierend auf dem Client Brain.",
          "3. Prüfe und freigebe die Creatives. Danach kannst du sie direkt als Meta-Kampagne deployen — inkl. Funnel-Zuordnung und Budget.",
          "4. Nach dem Launch trackt Zovany automatisch die Performance und optimiert die Kampagne autonom.",
        ],
      },
    ],
  },
  {
    id: "clients",
    name: "Kundenverwaltung",
    icon: Users,
    description: "Kunden anlegen, verwalten und analysieren",
    articles: [
      {
        id: "add-client",
        title: "Neuen Kunden anlegen",
        description: "Kunden erstellen und Grunddaten erfassen.",
        category: "clients",
        icon: Users,
        content: [
          'Unter "Kunden" kannst du über den "+ Neuer Kunde"-Button einen neuen Endkunden anlegen. Gib den Firmennamen, die Website-URL und optional Branche und Zielgruppe an.',
          "Zovany startet automatisch eine Website-Analyse und erstellt einen Brand Styleguide inkl. Farbpalette, Tonalität und Markenwerte.",
          "Danach wird ein dediziertes Client Brain für diesen Kunden erstellt — eine isolierte, lernende KI-Instanz, die alle Markeninformationen speichert.",
        ],
      },
      {
        id: "meta-connection",
        title: "Meta-Integration verbinden",
        description: "Facebook & Instagram Werbekonten anbinden.",
        category: "clients",
        icon: Link2,
        content: [
          "Die Meta-Integration ist die einzige Verbindung, die pro Endkunde eingerichtet werden muss. Alle anderen KI-Dienste laufen zentral über Zovany.",
          "Gehe zur Kundenseite → Meta-Integration → Verbinden. Du wirst zu Meta weitergeleitet, wo du die notwendigen Berechtigungen erteilst.",
          "Zovany benötigt Zugriff auf: Werbekonten, Seiten und Instagram-Konten des Kunden. Nach der Autorisierung synchronisiert Zovany automatisch die Kampagnendaten.",
        ],
      },
      ...(CLIENT_PORTAL_ENABLED ? [{
        id: "client-portal",
        title: "White-Label Kundenportal",
        description: "Brandbare Portale für deine Endkunden.",
        category: "clients",
        icon: Globe,
        content: [
          "Jeder Endkunde kann ein eigenes Portal erhalten — vollständig im Branding deiner Agentur. Deine Kunden sehen nie das Zovany-Branding.",
          "Im Portal können Endkunden Creatives freigeben, den Content-Kalender einsehen und Performance-Reports abrufen.",
          'Du findest die Portal-Einstellungen auf der Kundenseite unter "Portal". Dort kannst du Logo, Farben und den Zugangslink konfigurieren.',
        ],
      }] : []),
    ],
  },
  {
    id: "brain",
    name: "Client Brain",
    icon: Brain,
    description: "KI-Gedächtnis und Markenkontext",
    articles: [
      {
        id: "brain-overview",
        title: "Was ist das Client Brain?",
        description: "Dediziertes KI-Gedächtnis pro Kunde verstehen.",
        category: "brain",
        icon: Brain,
        content: [
          "Das Client Brain ist eine isolierte KI-Instanz für jeden deiner Kunden. Es speichert Markenkontext, Creative Learnings und Performance-Signale.",
          "Je mehr Daten das Brain sammelt, desto besser werden die automatisch generierten Strategien und Creatives.",
          "Das Brain lernt aus: Website-Analyse, Wettbewerberdaten, Kampagnen-Performance, Creative-Freigaben und manuellen Notizen, die du hinzufügst.",
        ],
      },
      {
        id: "brain-training",
        title: "Brain trainieren & füttern",
        description: "So wird dein Client Brain immer besser.",
        category: "brain",
        icon: Zap,
        content: [
          "Das Client Brain lernt automatisch aus jeder Aktion: Website-Analyse, Strategie-Erstellung, Creative-Generierung und Kampagnen-Performance.",
          "Du kannst das Brain auch manuell mit Informationen füttern — z.B. besondere Markenrichtlinien, vergangene Kampagnen-Ergebnisse oder Kundenfeedback.",
          "Tipp: Je detaillierter die Informationen im Brain, desto passgenauer die KI-Outputs. Investiere anfangs etwas Zeit in das Training.",
        ],
      },
    ],
  },
  {
    id: "campaigns",
    name: "Kampagnen",
    icon: Megaphone,
    description: "Kampagnen erstellen, deployen und optimieren",
    articles: [
      {
        id: "campaign-creation",
        title: "Kampagne erstellen",
        description: "Von der Strategie zum Live-Deployment.",
        category: "campaigns",
        icon: Megaphone,
        content: [
          "Kampagnen in Zovany bestehen aus drei Phasen: Strategie → Creatives → Deployment.",
          "In der Strategiephase analysiert Zovany Zielgruppe, Markt und Wettbewerb und erstellt eine datenbasierte Werbestrategie.",
          "Basierend auf der Strategie generiert der Creative Hub automatisch Texte, Hooks, Visuals und Format-Varianten.",
          "Nach der Freigabe deployst du die Kampagne direkt auf Meta — inkl. Budget, Funnel-Zuordnung und Targeting.",
        ],
      },
      {
        id: "auto-optimization",
        title: "Autonome Optimierung",
        description: "KI-gestützte Performance-Optimierung.",
        category: "campaigns",
        icon: Zap,
        content: [
          "Nach dem Launch überwacht Zovany die Kampagnen-Performance kontinuierlich und trifft automatische Optimierungsentscheidungen.",
          "Underperformer werden pausiert, Top-Performer skaliert, und Creative Fatigue wird frühzeitig erkannt.",
          "Du kannst die Optimierungsregeln anpassen und entscheiden, welche Aktionen automatisch und welche erst nach Freigabe durchgeführt werden.",
        ],
      },
    ],
  },
  {
    id: "creatives",
    name: "Creative Hub",
    icon: Palette,
    description: "Creatives generieren und verwalten",
    articles: [
      {
        id: "creative-generation",
        title: "Creatives generieren",
        description: "KI-gestützte Erstellung von Werbemitteln.",
        category: "creatives",
        icon: Palette,
        content: [
          "Der Creative Hub generiert komplette Werbemittel basierend auf dem Client Brain: Texte, Hooks, Headlines und Visuals.",
          "Jedes Creative wird format-spezifisch erstellt — optimiert für Feed, Story oder Reel.",
          "Du kannst generierte Creatives bearbeiten, Varianten erstellen lassen und sie direkt für Kampagnen verwenden.",
        ],
      },
      {
        id: "video-upload",
        title: "Videos hochladen & analysieren",
        description: "Video-Ads erstellen und KI-analysieren lassen.",
        category: "creatives",
        icon: Play,
        content: [
          "Lade Videos direkt hoch oder importiere sie aus Google Drive oder Dropbox.",
          "Zovany analysiert jedes Video automatisch auf: Brand-Fit, Hook-Stärke, Zielgruppen-Match und gibt Verbesserungsvorschläge.",
          "Analysierte Videos können direkt als Meta Video-Ads deployed werden — als Reels, Stories oder Feed Videos.",
        ],
      },
    ],
  },
  {
    id: "billing",
    name: "Credits & Abrechnung",
    icon: CreditCard,
    description: "Pläne, Credits und Zahlungen",
    articles: [
      {
        id: "credits-system",
        title: "Wie funktionieren Credits?",
        description: "Credit-System und Verbrauch verstehen.",
        category: "billing",
        icon: CreditCard,
        content: [
          "Zovany arbeitet mit einem Credit-System. Jede KI-Aktion (Analyse, Strategie, Creative-Generierung) verbraucht Credits.",
          "Dein monatliches Credit-Kontingent hängt von deinem Plan ab. Du siehst deinen aktuellen Verbrauch jederzeit in der Sidebar.",
          "Credits können zusätzlich zum Plan manuell aufgeladen werden. Aufgeladene Credits verfallen nicht am Monatsende.",
        ],
      },
      {
        id: "plans",
        title: "Pläne & Upgrades",
        description: "Free, Starter, Growth, Professional, Agency.",
        category: "billing",
        icon: Zap,
        content: [
          "Zovany bietet verschiedene Pläne für unterschiedliche Agenturgrößen: Free, Starter, Growth, Professional und Agency.",
          "Jeder Plan unterscheidet sich in: monatliche Credits, Anzahl verwaltbare Kunden und verfügbare Features.",
          "Du kannst jederzeit upgraden. Der Wechsel wird sofort wirksam, und du erhältst anteilig die Credits des neuen Plans.",
        ],
      },
    ],
  },
  {
    id: "privacy",
    name: "Datenschutz & Sicherheit",
    icon: Shield,
    description: "DSGVO, Datenschutz und Sicherheitsarchitektur",
    articles: [
      {
        id: "gdpr",
        title: "DSGVO-orientierte Architektur",
        description: "Wie Zovany mit Datenschutz umgeht.",
        category: "privacy",
        icon: Shield,
        content: [
          "Zovany ist datenschutzfreundlich aufgebaut. Wir setzen auf EU-orientierte Infrastruktur und datensparsame KI-Architektur.",
          "Für zentrale Dienstleister bestehen Auftragsverarbeitungsverträge (AVVs). Die Datenverarbeitung erfolgt so datensparmsam wie möglich.",
          "Kundendaten sind in isolierten Client Brains gespeichert — kein Cross-Client Data Sharing ohne explizite Zustimmung.",
        ],
      },
      {
        id: "data-deletion",
        title: "Daten löschen & exportieren",
        description: "Account-Löschung und Datenexport.",
        category: "privacy",
        icon: Settings,
        content: [
          "Du kannst jederzeit einen vollständigen Export deiner Daten anfordern. Der Export enthält alle Kundendaten, Kampagnen und Brain-Inhalte.",
          "Bei einer Account-Löschung werden alle deine Daten innerhalb von 30 Tagen unwiderruflich gelöscht — inkl. aller Client Brains und Kampagnendaten.",
          'Die Löschung kann in den Einstellungen unter "Account" angefordert werden.',
        ],
      },
    ],
  },
];

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function DocsPage() {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedArticle, setSelectedArticle] = useState<DocArticle | null>(null);

  // Filter articles by search
  const filteredCategories = categories
    .map((cat) => ({
      ...cat,
      articles: cat.articles.filter(
        (a) =>
          !searchQuery ||
          a.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
          a.description.toLowerCase().includes(searchQuery.toLowerCase())
      ),
    }))
    .filter((cat) => cat.articles.length > 0);

  const activeCategory = selectedCategory
    ? categories.find((c) => c.id === selectedCategory)
    : null;

  return (
    <div>
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-1">
          <BookOpen className="h-5 w-5 text-indigo-500" />
          <h1 className="text-2xl font-semibold text-slate-900">Dokumentation</h1>
        </div>
        <p className="text-sm text-slate-500 mt-1">
          Anleitungen, Erklärungen und Best Practices für Zovany.
        </p>
      </div>

      {/* Search */}
      <div className="relative mb-8">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
        <input
          type="text"
          placeholder="Dokumentation durchsuchen…"
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setSelectedCategory(null);
            setSelectedArticle(null);
          }}
          className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100 transition-all"
        />
      </div>

      {/* Article Detail View */}
      {selectedArticle ? (
        <div>
          <button
            onClick={() => setSelectedArticle(null)}
            className="mb-6 flex items-center gap-1.5 text-sm text-slate-500 hover:text-indigo-600 transition-colors"
          >
            <ChevronRight className="h-3.5 w-3.5 rotate-180" />
            Zurück zur Übersicht
          </button>

          <div className="rounded-2xl border border-slate-200 bg-white p-8">
            <div className="flex items-center gap-3 mb-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50">
                <selectedArticle.icon className="h-4.5 w-4.5 text-indigo-600" />
              </div>
              <div>
                <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wide">
                  {categories.find((c) => c.id === selectedArticle.category)?.name}
                </span>
                <h2 className="text-lg font-semibold text-slate-900">{selectedArticle.title}</h2>
              </div>
            </div>

            <div className="mt-6 space-y-4">
              {selectedArticle.content.map((paragraph, i) => (
                <p key={i} className="text-sm leading-relaxed text-slate-600">
                  {paragraph}
                </p>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Quick Start Cards */}
          {!searchQuery && !selectedCategory && (
            <div className="mb-10">
              <h2 className="text-sm font-semibold text-slate-900 mb-4">Schnellstart</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {[
                  {
                    title: "Kunde anlegen",
                    desc: "Neuen Kunden erstellen und Website analysieren",
                    icon: Users,
                    article: categories[1].articles[0],
                  },
                  {
                    title: "Erste Kampagne",
                    desc: "Von der Strategie zum Live-Deployment",
                    icon: Megaphone,
                    article: categories[0].articles[2],
                  },
                  {
                    title: "Creatives erstellen",
                    desc: "KI-generierte Werbemittel im Markenstil",
                    icon: Palette,
                    article: categories[4].articles[0],
                  },
                ].map((card) => (
                  <button
                    key={card.title}
                    onClick={() => setSelectedArticle(card.article)}
                    className="group rounded-xl border border-slate-200 bg-white p-5 text-left hover:border-indigo-200 hover:shadow-sm transition-all"
                  >
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 mb-3 group-hover:bg-indigo-100 transition-colors">
                      <card.icon className="h-4 w-4 text-indigo-600" />
                    </div>
                    <p className="text-sm font-medium text-slate-900">{card.title}</p>
                    <p className="text-xs text-slate-500 mt-1">{card.desc}</p>
                    <div className="flex items-center gap-1 mt-3 text-xs text-indigo-500 opacity-0 group-hover:opacity-100 transition-opacity">
                      Lesen <ArrowRight className="h-3 w-3" />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Category Grid */}
          <div>
            <h2 className="text-sm font-semibold text-slate-900 mb-4">
              {searchQuery ? `Ergebnisse für „${searchQuery}"` : "Alle Themen"}
            </h2>
            <div className="space-y-6">
              {(searchQuery ? filteredCategories : selectedCategory && activeCategory ? [activeCategory] : categories).map(
                (cat) => (
                  <div key={cat.id}>
                    <div className="flex items-center gap-2.5 mb-3">
                      <div className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-100">
                        <cat.icon className="h-3.5 w-3.5 text-slate-600" />
                      </div>
                      <h3 className="text-[13px] font-semibold text-slate-800">{cat.name}</h3>
                      <span className="text-[11px] text-slate-400">
                        {cat.articles.length} {cat.articles.length === 1 ? "Artikel" : "Artikel"}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {cat.articles.map((article) => (
                        <button
                          key={article.id}
                          onClick={() => setSelectedArticle(article)}
                          className="group flex items-start gap-3.5 rounded-xl border border-slate-100 bg-white px-4 py-3.5 text-left hover:border-slate-200 hover:shadow-sm transition-all"
                        >
                          <article.icon className="mt-0.5 h-4 w-4 shrink-0 text-slate-400 group-hover:text-indigo-500 transition-colors" />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-800 group-hover:text-indigo-600 transition-colors">
                              {article.title}
                            </p>
                            <p className="text-xs text-slate-400 mt-0.5 line-clamp-1">
                              {article.description}
                            </p>
                          </div>
                          <ChevronRight className="ml-auto mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-300 group-hover:text-indigo-400 transition-colors" />
                        </button>
                      ))}
                    </div>
                  </div>
                )
              )}

              {filteredCategories.length === 0 && searchQuery && (
                <div className="rounded-xl border border-slate-100 bg-slate-50/50 py-12 text-center">
                  <Search className="mx-auto h-5 w-5 text-slate-300 mb-2" />
                  <p className="text-sm text-slate-500">
                    Keine Artikel gefunden für &bdquo;{searchQuery}&ldquo;
                  </p>
                  <button
                    onClick={() => setSearchQuery("")}
                    className="mt-2 text-xs text-indigo-500 hover:text-indigo-600"
                  >
                    Suche zurücksetzen
                  </button>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
