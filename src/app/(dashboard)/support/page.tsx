"use client";

import { useState, useEffect, useCallback } from "react";
import {
  HelpCircle,
  MessageSquare,
  Mail,
  Clock,
  CheckCircle2,
  AlertCircle,
  Send,
  ChevronDown,
  ChevronRight,
  Zap,
  Shield,
  CreditCard,
  Link2,
  Palette,
  Brain,
  Megaphone,
  ArrowLeft,
  User,
  Loader2,
} from "lucide-react";
import { CLIENT_PORTAL_ENABLED } from "@/config/features";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface FaqItem {
  question: string;
  answer: string;
}

interface TicketCategory {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface TicketMessage {
  id: string;
  senderType: string;
  senderName: string;
  body: string;
  createdAt: string;
}

interface UserTicket {
  id: string;
  ticketNumber: string;
  subject: string;
  category: string;
  priority: string;
  status: string;
  createdAt: string;
  messages: TicketMessage[];
}

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

const faqItems: FaqItem[] = [
  {
    question: "Wie funktioniert das Credit-System?",
    answer:
      "Jede KI-Aktion (Analyse, Strategie, Creative-Generierung) verbraucht Credits. Dein monatliches Kontingent hängt von deinem Plan ab. Credits können zusätzlich manuell aufgeladen werden — aufgeladene Credits verfallen nicht am Monatsende.",
  },
  {
    question: "Brauche ich eigene API-Keys für die KI-Dienste?",
    answer:
      "Nein. Alle KI-Dienste (Gemini, Manus, Nano Banana) laufen zentral über Zovany. Du brauchst keine eigenen API-Keys und hast keine Extra-KI-Kosten. Die einzige Verbindung, die pro Kunde eingerichtet wird, ist die Meta-Integration.",
  },
  {
    question: "Wie verbinde ich die Meta-Integration?",
    answer:
      "Gehe zur Kundenseite → Meta-Integration → Verbinden. Du wirst zu Meta weitergeleitet und erteilst die notwendigen Berechtigungen. Zovany benötigt Zugriff auf Werbekonten, Seiten und Instagram-Konten.",
  },
  ...(CLIENT_PORTAL_ENABLED ? [{
    question: "Können meine Kunden ein eigenes Portal nutzen?",
    answer:
      "Ja. Jeder Endkunde kann ein White-Label Portal erhalten — vollständig im Branding deiner Agentur. Kunden können dort Creatives freigeben, den Content-Kalender einsehen und Performance-Reports abrufen.",
  }] : []),
  {
    question: "Was passiert mit meinen Daten bei einer Kündigung?",
    answer:
      "Du kannst jederzeit einen vollständigen Datenexport anfordern. Bei Account-Löschung werden alle Daten innerhalb von 30 Tagen unwiderruflich gelöscht — inkl. aller Client Brains und Kampagnendaten.",
  },
  {
    question: "Wie funktioniert die autonome Optimierung?",
    answer:
      "Nach dem Kampagnen-Launch überwacht Zovany die Performance kontinuierlich. Underperformer werden automatisch pausiert, Top-Performer skaliert und Creative Fatigue frühzeitig erkannt. Du kannst einstellen, welche Aktionen automatisch laufen.",
  },
  {
    question: "Ist Zovany DSGVO-konform?",
    answer:
      "Zovany ist datenschutzfreundlich aufgebaut. Wir setzen auf EU-orientierte Infrastruktur, datensparsame KI-Architektur und haben AVVs mit zentralen Dienstleistern geschlossen. Kundendaten sind in isolierten Client Brains gespeichert.",
  },
  {
    question: "Wie schnell bekomme ich Support?",
    answer:
      "Wir antworten in der Regel innerhalb von 24 Stunden auf Support-Anfragen. Bei kritischen Problemen (z.B. Kampagnen-Ausfälle) priorisieren wir die Bearbeitung.",
  },
];

const ticketCategories: TicketCategory[] = [
  { id: "technical", label: "Technisches Problem", icon: AlertCircle },
  { id: "billing", label: "Abrechnung & Credits", icon: CreditCard },
  { id: "meta", label: "Meta-Integration", icon: Link2 },
  { id: "creatives", label: "Creatives & KI", icon: Palette },
  { id: "brain", label: "Client Brain", icon: Brain },
  { id: "campaigns", label: "Kampagnen", icon: Megaphone },
  { id: "feature", label: "Feature-Anfrage", icon: Zap },
  { id: "other", label: "Sonstiges", icon: MessageSquare },
];

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

const STATUS_LABELS: Record<string, { label: string; color: string; bg: string }> = {
  open: { label: "Offen", color: "text-amber-600", bg: "bg-amber-50 border-amber-200" },
  in_progress: { label: "In Bearbeitung", color: "text-blue-600", bg: "bg-blue-50 border-blue-200" },
  resolved: { label: "Gelöst", color: "text-emerald-600", bg: "bg-emerald-50 border-emerald-200" },
  closed: { label: "Geschlossen", color: "text-slate-500", bg: "bg-slate-50 border-slate-200" },
};

function timeAgo(dateStr: string): string {
  const now = new Date();
  const date = new Date(dateStr);
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "gerade eben";
  if (diffMin < 60) return `vor ${diffMin}m`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `vor ${diffH}h`;
  const diffD = Math.floor(diffH / 24);
  if (diffD < 7) return `vor ${diffD}d`;
  return date.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "2-digit" });
}

export default function SupportPage() {
  const [expandedFaq, setExpandedFaq] = useState<number | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [formCategory, setFormCategory] = useState("");
  const [formSubject, setFormSubject] = useState("");
  const [formMessage, setFormMessage] = useState("");
  const [formPriority, setFormPriority] = useState<"normal" | "high">("normal");
  const [formSent, setFormSent] = useState(false);
  const [formLoading, setFormLoading] = useState(false);

  // Ticket history
  const [tickets, setTickets] = useState<UserTicket[]>([]);
  const [ticketsLoading, setTicketsLoading] = useState(true);
  const [selectedTicket, setSelectedTicket] = useState<UserTicket | null>(null);

  const fetchTickets = useCallback(async () => {
    try {
      const res = await fetch("/api/support/tickets");
      const data = await res.json();
      if (Array.isArray(data)) setTickets(data);
    } catch { /* ignore */ }
    setTicketsLoading(false);
  }, []);

  useEffect(() => {
    fetchTickets(); // eslint-disable-line react-hooks/set-state-in-effect
  }, [fetchTickets]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formCategory || !formSubject || !formMessage) return;

    setFormLoading(true);

    try {
      await fetch("/api/support/ticket", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: formCategory,
          subject: formSubject,
          message: formMessage,
          priority: formPriority,
        }),
      });
    } catch { /* ignore */ }

    setFormLoading(false);
    setFormSent(true);
    fetchTickets();
  };

  const resetForm = () => {
    setFormCategory("");
    setFormSubject("");
    setFormMessage("");
    setFormPriority("normal");
    setFormSent(false);
    setShowForm(false);
  };

  return (
    <div>
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-1">
          <HelpCircle className="h-5 w-5 text-indigo-500" />
          <h1 className="text-2xl font-semibold text-slate-900">Support</h1>
        </div>
        <p className="text-sm text-slate-500 mt-1">
          Hilfe, häufige Fragen und direkter Kontakt zum Zovany-Team.
        </p>
      </div>

      {/* Contact Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-10">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 mb-3">
            <Mail className="h-4 w-4 text-indigo-600" />
          </div>
          <p className="text-sm font-medium text-slate-900">E-Mail Support</p>
          <p className="text-xs text-slate-500 mt-1">support@example.invalid</p>
          <p className="text-[11px] text-slate-400 mt-2 flex items-center gap-1">
            <Clock className="h-3 w-3" /> Antwort innerhalb von 24h
          </p>
        </div>

        <button
          onClick={() => {
            setShowForm(true);
            setFormSent(false);
          }}
          className="group rounded-xl border border-slate-200 bg-white p-5 text-left hover:border-indigo-200 hover:shadow-sm transition-all"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-orange-50 mb-3 group-hover:bg-orange-100 transition-colors">
            <MessageSquare className="h-4 w-4 text-orange-600" />
          </div>
          <p className="text-sm font-medium text-slate-900">Support-Anfrage</p>
          <p className="text-xs text-slate-500 mt-1">Ticket direkt erstellen</p>
          <p className="text-[11px] text-indigo-500 mt-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
            Formular öffnen <ChevronRight className="h-3 w-3" />
          </p>
        </button>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 mb-3">
            <Shield className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="text-sm font-medium text-slate-900">Status</p>
          <p className="text-xs text-slate-500 mt-1">Alle Systeme operational</p>
          <p className="text-[11px] text-emerald-500 mt-2 flex items-center gap-1">
            <CheckCircle2 className="h-3 w-3" /> Keine Störungen
          </p>
        </div>
      </div>

      {/* Support Ticket Form */}
      {showForm && (
        <div className="mb-10">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900">Support-Anfrage erstellen</h2>
            <button
              onClick={resetForm}
              className="text-xs text-slate-400 hover:text-slate-600 transition-colors"
            >
              Schließen
            </button>
          </div>

          {formSent ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-8 text-center">
              <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-500 mb-3" />
              <h3 className="text-base font-semibold text-slate-900 mb-1">
                Anfrage gesendet
              </h3>
              <p className="text-sm text-slate-500 mb-4">
                Wir haben deine Anfrage erhalten und melden uns schnellstmöglich bei dir.
              </p>
              <button
                onClick={resetForm}
                className="text-sm text-indigo-500 hover:text-indigo-600 font-medium transition-colors"
              >
                Weitere Anfrage stellen
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
              {/* Category */}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-2">
                  Kategorie
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {ticketCategories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setFormCategory(cat.id)}
                      className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium transition-all ${
                        formCategory === cat.id
                          ? "border-indigo-300 bg-indigo-50 text-indigo-700"
                          : "border-slate-150 bg-white text-slate-600 hover:border-slate-300"
                      }`}
                    >
                      <cat.icon className="h-3.5 w-3.5" />
                      {cat.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Priority */}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-2">
                  Priorität
                </label>
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => setFormPriority("normal")}
                    className={`flex items-center gap-2 rounded-lg border px-4 py-2 text-xs font-medium transition-all ${
                      formPriority === "normal"
                        ? "border-slate-300 bg-slate-50 text-slate-700"
                        : "border-slate-150 text-slate-500 hover:border-slate-300"
                    }`}
                  >
                    <div className="h-2 w-2 rounded-full bg-slate-400" />
                    Normal
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormPriority("high")}
                    className={`flex items-center gap-2 rounded-lg border px-4 py-2 text-xs font-medium transition-all ${
                      formPriority === "high"
                        ? "border-red-300 bg-red-50 text-red-700"
                        : "border-slate-150 text-slate-500 hover:border-slate-300"
                    }`}
                  >
                    <div className="h-2 w-2 rounded-full bg-red-400" />
                    Dringend
                  </button>
                </div>
              </div>

              {/* Subject */}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Betreff
                </label>
                <input
                  type="text"
                  value={formSubject}
                  onChange={(e) => setFormSubject(e.target.value)}
                  placeholder="Kurze Beschreibung des Problems…"
                  required
                  className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100 transition-all"
                />
              </div>

              {/* Message */}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Nachricht
                </label>
                <textarea
                  value={formMessage}
                  onChange={(e) => setFormMessage(e.target.value)}
                  placeholder="Beschreibe dein Anliegen möglichst genau. Screenshots oder Fehlermeldungen helfen uns, schneller zu helfen."
                  required
                  rows={5}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100 transition-all resize-none"
                />
              </div>

              {/* Submit */}
              <div className="flex items-center justify-between pt-1">
                <p className="text-[11px] text-slate-400">
                  Wir melden uns in der Regel innerhalb von 24 Stunden.
                </p>
                <button
                  type="submit"
                  disabled={!formCategory || !formSubject || !formMessage || formLoading}
                  className="flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                >
                  {formLoading ? (
                    <div className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  Absenden
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Ticket History */}
      <div className="mb-10">
        <h2 className="text-sm font-semibold text-slate-900 mb-4">Meine Anfragen</h2>

        {/* Ticket Detail View */}
        {selectedTicket ? (
          <div>
            <button
              onClick={() => setSelectedTicket(null)}
              className="mb-4 flex items-center gap-1.5 text-xs text-slate-500 hover:text-indigo-600 transition-colors"
            >
              <ArrowLeft className="h-3 w-3" />
              Zurück
            </button>
            <div className="rounded-xl border border-slate-200 bg-white p-5 mb-3">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[11px] font-mono text-slate-400">{selectedTicket.ticketNumber}</span>
                <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${(STATUS_LABELS[selectedTicket.status] || STATUS_LABELS.open).bg} ${(STATUS_LABELS[selectedTicket.status] || STATUS_LABELS.open).color}`}>
                  {(STATUS_LABELS[selectedTicket.status] || STATUS_LABELS.open).label}
                </span>
              </div>
              <h3 className="text-sm font-semibold text-slate-900">{selectedTicket.subject}</h3>
              <p className="text-[11px] text-slate-400 mt-1">{timeAgo(selectedTicket.createdAt)}</p>
            </div>
            <div className="space-y-2">
              {selectedTicket.messages.map((msg) => {
                const isAdmin = msg.senderType === "admin";
                return (
                  <div
                    key={msg.id}
                    className={`rounded-xl border p-4 ${
                      isAdmin
                        ? "border-indigo-100 bg-indigo-50/30 ml-6"
                        : "border-slate-100 bg-white mr-6"
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1.5">
                      <div className={`flex h-5 w-5 items-center justify-center rounded-full ${isAdmin ? "bg-indigo-100" : "bg-slate-100"}`}>
                        {isAdmin ? <Shield className="h-2.5 w-2.5 text-indigo-600" /> : <User className="h-2.5 w-2.5 text-slate-500" />}
                      </div>
                      <span className="text-xs font-medium text-slate-700">{msg.senderName}</span>
                      <span className="text-[11px] text-slate-400">{timeAgo(msg.createdAt)}</span>
                      {isAdmin && <span className="text-[10px] font-medium text-indigo-500">Support</span>}
                    </div>
                    <p className="text-sm leading-relaxed text-slate-600 whitespace-pre-wrap pl-7">{msg.body}</p>
                  </div>
                );
              })}
            </div>
          </div>
        ) : ticketsLoading ? (
          <div className="py-8 text-center">
            <Loader2 className="mx-auto h-4 w-4 animate-spin text-slate-300" />
          </div>
        ) : tickets.length === 0 ? (
          <div className="rounded-xl border border-slate-100 bg-slate-50/50 py-8 text-center">
            <CheckCircle2 className="mx-auto h-5 w-5 text-slate-300 mb-1.5" />
            <p className="text-xs text-slate-400">Noch keine Anfragen erstellt</p>
          </div>
        ) : (
          <div className="space-y-2">
            {tickets.map((ticket) => {
              const st = STATUS_LABELS[ticket.status] || STATUS_LABELS.open;
              const lastMsg = ticket.messages[ticket.messages.length - 1];
              const hasAdminReply = ticket.messages.some((m) => m.senderType === "admin");
              return (
                <button
                  key={ticket.id}
                  onClick={() => setSelectedTicket(ticket)}
                  className="group w-full flex items-center gap-3 rounded-xl border border-slate-100 bg-white px-4 py-3.5 text-left hover:border-slate-200 hover:shadow-sm transition-all"
                >
                  <div className={`h-2 w-2 shrink-0 rounded-full ${
                    ticket.status === "open" ? "bg-amber-400" :
                    ticket.status === "in_progress" ? "bg-blue-400" :
                    ticket.status === "resolved" ? "bg-emerald-400" : "bg-slate-300"
                  }`} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium text-slate-800 truncate group-hover:text-indigo-600 transition-colors">
                        {ticket.subject}
                      </p>
                      {hasAdminReply && (
                        <span className="shrink-0 rounded-full bg-indigo-50 border border-indigo-100 px-1.5 py-0.5 text-[9px] font-semibold text-indigo-500">
                          Neue Antwort
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                      {lastMsg ? lastMsg.body.slice(0, 80) : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] text-slate-400">{timeAgo(ticket.createdAt)}</span>
                    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${st.bg} ${st.color}`}>
                      {st.label}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* FAQ */}
      <div>
        <h2 className="text-sm font-semibold text-slate-900 mb-4">Häufige Fragen</h2>
        <div className="space-y-2">
          {faqItems.map((faq, i) => (
            <div
              key={i}
              className="rounded-xl border border-slate-100 bg-white overflow-hidden transition-all"
            >
              <button
                onClick={() => setExpandedFaq(expandedFaq === i ? null : i)}
                className="flex w-full items-center justify-between px-5 py-4 text-left"
              >
                <span className="text-sm font-medium text-slate-800 pr-4">{faq.question}</span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 ${
                    expandedFaq === i ? "rotate-180" : ""
                  }`}
                />
              </button>
              {expandedFaq === i && (
                <div className="px-5 pb-4">
                  <p className="text-sm leading-relaxed text-slate-500">{faq.answer}</p>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
