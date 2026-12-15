"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { usePathname } from "next/navigation";
import { useAktiveBrand } from "@/components/layout/brand-provider";
import { ALTE_OBERFLAECHE } from "@/config/features";
import {
  MessageSquare,
  Send,
  Loader2,
  X,
  Sparkles,
  User,
  Bot,
  Coins,
  FileText,
  Lightbulb,
  Minimize2,
  Maximize2,
  Plus,
  Trash2,
  ArrowLeft,
} from "lucide-react";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  creditsUsed?: number;
  sourceBlocks?: string[];
}

interface ClientInfo {
  id: string;
  name: string;
}

interface ConversationSummary {
  id: string;
  clientId: string;
  mode: string;
  title: string;
  messageCount: number;
  totalCreditsUsed: number;
  lastMessageAt: string;
  createdAt: string;
  client?: { name: string };
}

type Mode = "general" | "strategy" | "creative" | "performance" | "report" | "insights";
type PanelView = "chat" | "report" | "insights";

const MODES: { key: Mode; label: string }[] = [
  { key: "general", label: "Allgemein" },
  { key: "strategy", label: "Strategie" },
  { key: "creative", label: "Creative" },
  { key: "performance", label: "Performance" },
  { key: "report", label: "Report" },
  { key: "insights", label: "Insights" },
];

const MODE_LABELS: Record<string, string> = {
  general: "Allgemein",
  strategy: "Strategie",
  creative: "Creative",
  performance: "Performance",
  report: "Report",
  insights: "Insights",
};

// ---------------------------------------------------------------------------
// Context Detection
// ---------------------------------------------------------------------------

function detectPageContext(pathname: string): { mode: Mode; view: PanelView } {
  if (pathname.startsWith("/angles") || pathname.startsWith("/radar")) return { mode: "creative", view: "chat" };
  if (
    pathname.startsWith("/kampagnen-board") ||
    pathname.startsWith("/testrunden") ||
    pathname.startsWith("/tagesreport") ||
    pathname.startsWith("/profitabilitaet") ||
    pathname.startsWith("/historie")
  )
    return { mode: "performance", view: "chat" };
  if (pathname.includes("/creatives") || pathname.includes("/creative-hub")) return { mode: "creative", view: "chat" };
  if (pathname.includes("/campaigns")) return { mode: "performance", view: "chat" };
  if (pathname.includes("/auswertung")) return { mode: "performance", view: "chat" };
  if (pathname.includes("/clients/") && pathname.includes("/strategie")) return { mode: "strategy", view: "chat" };
  if (pathname.includes("/clients/") && pathname.includes("/analyse")) return { mode: "general", view: "chat" };
  if (pathname.includes("/report")) return { mode: "general", view: "report" };
  if (pathname.includes("/brain")) return { mode: "general", view: "chat" };
  return { mode: "general", view: "chat" };
}

// ---------------------------------------------------------------------------
// Clean markdown for display
// ---------------------------------------------------------------------------

function cleanMarkdown(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, "$1")
    .replace(/^#{1,4}\s*/gm, "")
    .replace(/```[a-z]*\n?/g, "")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^(\s*)([-•])\s*/gm, "$1- ");
}

// ---------------------------------------------------------------------------
// LocalStorage helpers
// ---------------------------------------------------------------------------

// (localStorage auto-restore removed — home view always shows first)

// ---------------------------------------------------------------------------
// Relative time formatting
// ---------------------------------------------------------------------------

function formatRelativeTime(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMin < 1) return "Gerade eben";
  if (diffMin < 60) return `vor ${diffMin} Min.`;
  if (diffHours < 24) return `vor ${diffHours} Std.`;
  if (diffDays < 7) return `vor ${diffDays} Tag${diffDays > 1 ? "en" : ""}`;
  return date.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" });
}

// ---------------------------------------------------------------------------
// Event system
// ---------------------------------------------------------------------------

type AIEvent = {
  action: "open";
  view?: PanelView;
  mode?: Mode;
  clientId?: string;
  message?: string;
};

const aiEventListeners = new Set<(event: AIEvent) => void>();

export function triggerAIPanel(event: AIEvent) {
  aiEventListeners.forEach((fn) => fn(event));
}

// ---------------------------------------------------------------------------
// Floating AI Panel Component
// ---------------------------------------------------------------------------

export function AIPanel() {
  const pathname = usePathname();
  const { brand, brands } = useAktiveBrand();

  // Panel state
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [view, setView] = useState<PanelView>("chat");

  // Chat state
  const clients: ClientInfo[] = brands;
  const [selectedClientId, setSelectedClientId] = useState<string>(brand?.id ?? "");
  const [mode, setMode] = useState<Mode>("general");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);

  // History state
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Report state
  const [report, setReport] = useState<Record<string, unknown> | null>(null);
  const [reportLoading, setReportLoading] = useState(false);

  // Insights state
  const [insights, setInsights] = useState<Record<string, unknown>[] | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const homeInputRef = useRef<HTMLTextAreaElement>(null);
  const skipResetRef = useRef(false);

  // Are we inside a conversation (showing messages)?
  const inConversation = messages.length > 0 || conversationId !== null;

  // Listen for external AI events
  useEffect(() => {
    const handler = (event: AIEvent) => {
      if (event.action === "open") {
        setOpen(true);
        if (event.view) setView(event.view);
        if (event.mode) setMode(event.mode);
        if (event.clientId) setSelectedClientId(event.clientId);
        if (event.message) setInput(event.message);
      }
    };
    aiEventListeners.add(handler);
    return () => { aiEventListeners.delete(handler); };
  }, []);

  // Das Panel arbeitet immer auf der aktiven Brand aus dem Brand-Switcher
  useEffect(() => {
    if (brand?.id) setSelectedClientId(brand.id);
  }, [brand?.id]);

  // Detect context from current page
  useEffect(() => {
    const ctx = detectPageContext(pathname);
    setMode(ctx.mode);
  }, [pathname]);

  // Auto-scroll chat
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // On client change — reset and fetch conversations
  useEffect(() => {
    if (skipResetRef.current) {
      skipResetRef.current = false;
      return;
    }

    setMessages([]);
    setConversationId(null);
    setReport(null);
    setInsights(null);

    // Fetch conversations for the new client (or all if none selected)
    fetchConversationsFor(selectedClientId);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedClientId]);

  // Also fetch conversations when panel opens
  useEffect(() => {
    if (open && view === "chat") {
      fetchConversationsFor(selectedClientId);
      if (!inConversation) {
        setTimeout(() => homeInputRef.current?.focus(), 200);
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, view]);

  // Focus chat input when entering conversation
  useEffect(() => {
    if (open && view === "chat" && inConversation) {
      setTimeout(() => inputRef.current?.focus(), 200);
    }
  }, [open, view, inConversation]);

  // ---------------------------------------------------------------------------
  // Conversation History
  // ---------------------------------------------------------------------------

  const fetchConversationsFor = useCallback(async (clientId: string) => {
    setHistoryLoading(true);
    try {
      const url = clientId ? `/api/brain/chat?clientId=${clientId}` : `/api/brain/chat`;
      const res = await fetch(url);
      const data = await res.json();
      if (data.conversations) setConversations(data.conversations);
    } catch { /* silent */ }
    finally { setHistoryLoading(false); }
  }, []);

  const loadConversation = useCallback(async (targetConversationId: string, targetClientId?: string) => {
    try {
      if (targetClientId && targetClientId !== selectedClientId) {
        skipResetRef.current = true;
        setSelectedClientId(targetClientId);
      }
      const res = await fetch(`/api/brain/chat?conversationId=${targetConversationId}`);
      const data = await res.json();
      if (data.messages && Array.isArray(data.messages)) {
        const loaded: ChatMessage[] = data.messages
          .filter((m: { role: string }) => m.role === "user" || m.role === "assistant")
          .map((m: { role: string; content: string; creditsUsed?: number }) => ({
            role: m.role as "user" | "assistant",
            content: m.content,
            creditsUsed: m.creditsUsed,
          }));
        setMessages(loaded);
        setConversationId(targetConversationId);
        const cid = targetClientId || selectedClientId;
        // conversation tracked in state only
      }
    } catch { /* silent */ }
  }, [selectedClientId]);

  const deleteConversation = useCallback(async (targetConversationId: string) => {
    setDeletingId(targetConversationId);
    try {
      await fetch(`/api/brain/chat?conversationId=${targetConversationId}`, { method: "DELETE" });
      setConversations((prev) => prev.filter((c) => c.id !== targetConversationId));
      if (conversationId === targetConversationId) {
        setConversationId(null);
        setMessages([]);
        // state reset handles cleanup
      }
    } catch { /* silent */ }
    finally { setDeletingId(null); }
  }, [conversationId, selectedClientId]);

  const goBackToList = useCallback(() => {
    setConversationId(null);
    setMessages([]);
    fetchConversationsFor(selectedClientId);
    setTimeout(() => homeInputRef.current?.focus(), 100);
  }, [selectedClientId, fetchConversationsFor]);

  // ---------------------------------------------------------------------------
  // Chat — send message (works from both home input and conversation input)
  // ---------------------------------------------------------------------------

  const sendMessage = useCallback(async (overrideInput?: string) => {
    const messageText = (overrideInput || input).trim();
    if (!messageText || !selectedClientId || loading) return;

    setInput("");
    setMessages((prev) => [...prev, { role: "user", content: messageText }]);
    setLoading(true);

    try {
      const res = await fetch("/api/brain/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId: selectedClientId,
          message: messageText,
          mode,
          conversationId,
        }),
      });
      const data = await res.json();
      if (data.error) {
        setMessages((prev) => [...prev, { role: "assistant", content: `Fehler: ${data.error}` }]);
      } else {
        if (data.conversationId) {
          setConversationId(data.conversationId);
          // tracked in React state
        }
        setMessages((prev) => [...prev, {
          role: "assistant",
          content: data.response,
          creditsUsed: data.creditsUsed,
          sourceBlocks: data.sourceBlocks,
        }]);
      }
    } catch {
      setMessages((prev) => [...prev, { role: "assistant", content: "Verbindungsfehler. Bitte versuche es erneut." }]);
    } finally {
      setLoading(false);
    }
  }, [input, selectedClientId, loading, mode, conversationId]);

  // ---------------------------------------------------------------------------
  // Report
  // ---------------------------------------------------------------------------

  const generateReport = useCallback(async () => {
    if (!selectedClientId || reportLoading) return;
    setReportLoading(true);
    setReport(null);
    try {
      const res = await fetch("/api/ai/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId: selectedClientId, timeRange: "30d" }),
      });
      const data = await res.json();
      setReport(data.error ? { error: data.error } : (data.report || data));
    } catch {
      setReport({ error: "Verbindungsfehler" });
    } finally {
      setReportLoading(false);
    }
  }, [selectedClientId, reportLoading]);

  // ---------------------------------------------------------------------------
  // Insights
  // ---------------------------------------------------------------------------

  const generateInsights = useCallback(async () => {
    if (!selectedClientId || insightsLoading) return;
    setInsightsLoading(true);
    setInsights(null);
    try {
      const res = await fetch("/api/ai/strategic-insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId: selectedClientId }),
      });
      const data = await res.json();
      setInsights(data.error ? [{ error: data.error }] : (data.insights || []));
    } catch {
      setInsights([{ error: "Verbindungsfehler" }]);
    } finally {
      setInsightsLoading(false);
    }
  }, [selectedClientId, insightsLoading]);

  const selectedClient = clients.find((c) => c.id === selectedClientId);

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  const panelWidth = expanded ? "w-[640px]" : "w-[420px]";
  const panelHeight = expanded ? "h-[85vh]" : "h-[600px]";

  return (
    <>
      {/* Floating Button */}
      {!open && (
        <button
          onClick={() => setOpen(true)}
          data-tour="ai-panel-trigger"
          className="fixed bottom-6 right-6 z-50 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-900 text-white shadow-lg hover:bg-slate-800 hover:shadow-xl transition-[background-color,box-shadow] duration-200"
          title="KI-Assistent öffnen"
        >
          <Sparkles className="h-6 w-6" />
        </button>
      )}

      {/* Panel */}
      {open && (
        <div
          className={`fixed bottom-6 right-6 z-50 ${panelWidth} ${panelHeight} flex flex-col rounded-2xl bg-white border border-slate-200 shadow-2xl transition-all duration-300 animate-in slide-in-from-bottom-4 fade-in`}
        >
          {/* Panel Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50 rounded-t-2xl">
            <div className="flex items-center gap-3">
              {/* Back button when in conversation */}
              {view === "chat" && inConversation && (
                <button
                  onClick={goBackToList}
                  className="p-1.5 -ml-1 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"
                  title="Zurück zur Übersicht"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
              )}
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-900">
                <Sparkles className="h-4 w-4 text-white" />
              </div>
              <div>
                <p className="text-[13px] font-semibold text-slate-900">KI-Assistent</p>
                <p className="text-[10px] text-slate-400">
                  {selectedClient ? selectedClient.name : "Keine Brand gewählt"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setExpanded(!expanded)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"
              >
                {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </button>
              <button
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* View Tabs */}
          <div className="flex items-center border-b border-slate-100 px-4">
            {[
              { key: "chat" as PanelView, label: "Chat", icon: MessageSquare },
              { key: "report" as PanelView, label: "Report", icon: FileText },
              { key: "insights" as PanelView, label: "Insights", icon: Lightbulb },
            ].map((tab) => (
              <button
                key={tab.key}
                onClick={() => setView(tab.key)}
                className={`flex items-center gap-1.5 px-3 py-2.5 text-[12px] font-medium border-b-2 transition-colors ${
                  view === tab.key
                    ? "border-indigo-500 text-indigo-600"
                    : "border-transparent text-slate-400 hover:text-slate-600"
                }`}
              >
                <tab.icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            ))}
            {ALTE_OBERFLAECHE && (
            <div className="ml-auto">
              <select
                value={selectedClientId}
                onChange={(e) => setSelectedClientId(e.target.value)}
                className="rounded-lg border-0 bg-transparent text-[11px] font-medium text-slate-500 py-1 pr-6 cursor-pointer hover:text-slate-700 focus:ring-0"
              >
                <option value="">Kunde...</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            )}
          </div>

          {/* Content Area */}
          <div className="flex-1 overflow-hidden flex flex-col min-h-0">

            {/* ============ CHAT VIEW ============ */}
            {view === "chat" && !inConversation && (
              /* ---- HOME: Input + Conversation List ---- */
              <div className="flex-1 flex flex-col min-h-0">
                {/* New chat input */}
                <div className="px-4 pt-4 pb-2">
                  {/* Mode pills */}
                  <div className="flex items-center gap-1 mb-3 overflow-x-auto">
                    {MODES.map((m) => (
                      <button
                        key={m.key}
                        onClick={() => setMode(m.key)}
                        className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-medium transition-all ${
                          mode === m.key
                            ? "bg-indigo-50 text-indigo-600"
                            : "text-slate-400 hover:bg-slate-50 hover:text-slate-600"
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-end gap-2">
                    <textarea
                      ref={homeInputRef}
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          sendMessage();
                        }
                      }}
                      placeholder={selectedClientId ? "Neuer Chat starten..." : "Erst Brand wählen..."}
                      disabled={!selectedClientId || loading}
                      rows={1}
                      className="flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[12px] text-slate-700 placeholder:text-slate-400 focus:border-slate-400 focus:ring-2 focus:ring-slate-200 focus:bg-white transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                    />
                    <button
                      onClick={() => sendMessage()}
                      disabled={!input.trim() || !selectedClientId || loading}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400 transition-colors"
                    >
                      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {/* Conversation list */}
                <div className="flex-1 overflow-y-auto border-t border-slate-100 mt-2">
                  <div className="px-4 py-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-400">
                      Letzte Chats
                    </p>
                  </div>

                  {historyLoading ? (
                    <div className="flex items-center justify-center py-8">
                      <Loader2 className="h-5 w-5 animate-spin text-slate-300" />
                    </div>
                  ) : conversations.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-8 text-center px-4">
                      <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-50 mb-2">
                        <MessageSquare className="h-4 w-4 text-slate-300" />
                      </div>
                      <p className="text-[12px] text-slate-400">Noch keine Chats</p>
                      <p className="text-[11px] text-slate-300 mt-0.5">
                        {selectedClientId ? "Starte oben deinen ersten Chat." : "Wähle oben eine Brand, um loszulegen."}
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-50">
                      {conversations.map((conv) => {
                        const clientName = conv.client?.name || clients.find((c) => c.id === conv.clientId)?.name;
                        const showClientBadge = !selectedClientId && clientName;

                        return (
                          <div
                            key={conv.id}
                            className="group flex items-center gap-3 px-4 py-2.5 cursor-pointer hover:bg-slate-50 transition-colors"
                            onClick={() => loadConversation(conv.id, conv.clientId)}
                          >
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-50 text-slate-400">
                              <MessageSquare className="h-3.5 w-3.5" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-[12px] font-medium text-slate-700 truncate">
                                {conv.title || "Unbenannter Chat"}
                              </p>
                              <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                                {showClientBadge && (
                                  <>
                                    <span className="inline-flex items-center rounded-md bg-indigo-50 px-1.5 py-0.5 text-[9px] font-semibold text-indigo-600 ring-1 ring-inset ring-indigo-100">
                                      {clientName}
                                    </span>
                                    <span className="text-[10px] text-slate-300">·</span>
                                  </>
                                )}
                                <span className="text-[10px] text-slate-400">
                                  {MODE_LABELS[conv.mode] || conv.mode}
                                </span>
                                <span className="text-[10px] text-slate-300">·</span>
                                <span className="text-[10px] text-slate-400">
                                  {formatRelativeTime(conv.lastMessageAt || conv.createdAt)}
                                </span>
                              </div>
                            </div>
                            <button
                              onClick={(e) => { e.stopPropagation(); deleteConversation(conv.id); }}
                              className="shrink-0 p-1.5 rounded-lg opacity-0 group-hover:opacity-100 hover:bg-red-50 text-slate-300 hover:text-red-500 transition-all"
                              title="Chat löschen"
                            >
                              {deletingId === conv.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {view === "chat" && inConversation && (
              /* ---- CONVERSATION: Messages + Input ---- */
              <>
                {/* Mode pills */}
                <div className="flex items-center gap-1 px-4 py-2 border-b border-slate-50 overflow-x-auto">
                  {MODES.map((m) => (
                    <button
                      key={m.key}
                      onClick={() => setMode(m.key)}
                      className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-medium transition-all ${
                        mode === m.key
                          ? "bg-indigo-50 text-indigo-600"
                          : "text-slate-400 hover:bg-slate-50 hover:text-slate-600"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                {/* Messages */}
                <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
                  {messages.map((msg, i) => (
                    <div
                      key={i}
                      className={`flex items-start gap-2 ${msg.role === "user" ? "flex-row-reverse" : ""}`}
                    >
                      <div
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                          msg.role === "user"
                            ? "bg-indigo-50 text-indigo-500"
                            : "bg-orange-50 text-orange-500"
                        }`}
                      >
                        {msg.role === "user" ? <User className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
                      </div>
                      <div
                        className={`max-w-[85%] rounded-xl px-3 py-2 text-[12px] leading-relaxed ${
                          msg.role === "user"
                            ? "bg-indigo-600 text-white"
                            : "bg-slate-50 text-slate-700 border border-slate-100"
                        }`}
                      >
                        <p className="whitespace-pre-wrap">{cleanMarkdown(msg.content)}</p>
                        {msg.creditsUsed !== undefined && msg.creditsUsed > 0 && (
                          <p className="mt-1 text-[10px] opacity-50 flex items-center gap-1">
                            <Coins className="h-3 w-3" /> {msg.creditsUsed} Credits
                          </p>
                        )}
                      </div>
                    </div>
                  ))}

                  {loading && (
                    <div className="flex items-start gap-2">
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-orange-500">
                        <Bot className="h-3.5 w-3.5" />
                      </div>
                      <div className="bg-slate-50 border border-slate-100 rounded-xl px-3 py-2">
                        <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
                      </div>
                    </div>
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* Input */}
                <div className="border-t border-slate-100 px-4 py-3">
                  <div className="flex items-end gap-2">
                    <textarea
                      ref={inputRef}
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          sendMessage();
                        }
                      }}
                      placeholder="Nachricht eingeben..."
                      disabled={loading}
                      rows={1}
                      className="flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[12px] text-slate-700 placeholder:text-slate-400 focus:border-slate-400 focus:ring-2 focus:ring-slate-200 focus:bg-white transition-all disabled:opacity-50"
                    />
                    <button
                      onClick={() => sendMessage()}
                      disabled={!input.trim() || loading}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400 transition-colors"
                    >
                      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* ============ REPORT VIEW ============ */}
            {view === "report" && (
              <div className="flex-1 overflow-y-auto px-4 py-4">
                {!selectedClientId ? (
                  <div className="flex flex-col items-center justify-center h-full text-center py-8">
                    <FileText className="h-8 w-8 text-slate-300 mb-3" />
                    <p className="text-[13px] font-medium text-slate-500">Brand wählen</p>
                    <p className="text-[11px] text-slate-400 mt-1">Wähle oben eine Brand, um einen Report zu erstellen.</p>
                  </div>
                ) : !report && !reportLoading ? (
                  <div className="flex flex-col items-center justify-center h-full text-center py-8">
                    <FileText className="h-8 w-8 text-slate-300 mb-3" />
                    <p className="text-[13px] font-medium text-slate-500">KI-Report generieren</p>
                    <p className="text-[11px] text-slate-400 mt-1 mb-4">Umfassende Analyse mit Empfehlungen (~4 Credits)</p>
                    <button onClick={generateReport} className="flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-[12px] font-medium text-white hover:shadow-md transition-all">
                      <Sparkles className="h-3.5 w-3.5" /> Report generieren
                    </button>
                  </div>
                ) : reportLoading ? (
                  <div className="flex flex-col items-center justify-center h-full text-center py-8">
                    <Loader2 className="h-8 w-8 animate-spin text-indigo-400 mb-3" />
                    <p className="text-[13px] font-medium text-slate-500">Report wird erstellt...</p>
                    <p className="text-[11px] text-slate-400 mt-1">Dies kann einige Sekunden dauern.</p>
                  </div>
                ) : report ? (
                  <div className="space-y-4">
                    {(report as Record<string, unknown>).error ? (
                      <div className="rounded-xl bg-red-50 border border-red-100 p-3 text-[12px] text-red-600">
                        {String((report as Record<string, unknown>).error)}
                      </div>
                    ) : (
                      <>
                        {(report as Record<string, unknown>).summary && (
                          <div className="rounded-xl bg-indigo-50 border border-indigo-100 p-4">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-500 mb-1">Zusammenfassung</p>
                            <p className="text-[12px] text-slate-700 leading-relaxed">{String((report as Record<string, unknown>).summary)}</p>
                          </div>
                        )}
                        {Array.isArray((report as Record<string, unknown>).keyFindings) && (
                          <div>
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">Erkenntnisse</p>
                            <div className="space-y-1.5">
                              {((report as Record<string, unknown>).keyFindings as string[]).map((f: string, i: number) => (
                                <div key={i} className="rounded-lg bg-white border border-slate-100 px-3 py-2 text-[12px] text-slate-600">{f}</div>
                              ))}
                            </div>
                          </div>
                        )}
                        {Array.isArray((report as Record<string, unknown>).recommendedNextSteps) && (
                          <div>
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">Nächste Schritte</p>
                            <div className="space-y-1.5">
                              {((report as Record<string, unknown>).recommendedNextSteps as string[]).map((s: string, i: number) => (
                                <div key={i} className="rounded-lg bg-emerald-50 border border-emerald-100 px-3 py-2 text-[12px] text-emerald-700">{s}</div>
                              ))}
                            </div>
                          </div>
                        )}
                        <button onClick={generateReport} className="text-[11px] text-indigo-500 hover:text-indigo-600 font-medium">Report neu generieren</button>
                      </>
                    )}
                  </div>
                ) : null}
              </div>
            )}

            {/* ============ INSIGHTS VIEW ============ */}
            {view === "insights" && (
              <div className="flex-1 overflow-y-auto px-4 py-4">
                {!selectedClientId ? (
                  <div className="flex flex-col items-center justify-center h-full text-center py-8">
                    <Lightbulb className="h-8 w-8 text-slate-300 mb-3" />
                    <p className="text-[13px] font-medium text-slate-500">Brand wählen</p>
                    <p className="text-[11px] text-slate-400 mt-1">Wähle oben eine Brand für strategische Insights.</p>
                  </div>
                ) : !insights && !insightsLoading ? (
                  <div className="flex flex-col items-center justify-center h-full text-center py-8">
                    <Lightbulb className="h-8 w-8 text-slate-300 mb-3" />
                    <p className="text-[13px] font-medium text-slate-500">Strategische Insights generieren</p>
                    <p className="text-[11px] text-slate-400 mt-1 mb-4">Priorisierte Empfehlungen basierend auf allen Daten (~2 Credits)</p>
                    <button onClick={generateInsights} className="flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-[12px] font-medium text-white hover:shadow-md transition-all">
                      <Sparkles className="h-3.5 w-3.5" /> Insights generieren
                    </button>
                  </div>
                ) : insightsLoading ? (
                  <div className="flex flex-col items-center justify-center h-full text-center py-8">
                    <Loader2 className="h-8 w-8 animate-spin text-indigo-400 mb-3" />
                    <p className="text-[13px] font-medium text-slate-500">Insights werden analysiert...</p>
                  </div>
                ) : insights ? (
                  <div className="space-y-3">
                    {insights.map((insight, i) => {
                      if ((insight as Record<string, unknown>).error) {
                        return <div key={i} className="rounded-xl bg-red-50 border border-red-100 p-3 text-[12px] text-red-600">{String((insight as Record<string, unknown>).error)}</div>;
                      }
                      const type = String((insight as Record<string, unknown>).type || "");
                      const priority = String((insight as Record<string, unknown>).priority || "medium");
                      const priorityColors: Record<string, string> = { high: "border-l-red-400 bg-red-50/30", medium: "border-l-amber-400 bg-amber-50/30", low: "border-l-emerald-400 bg-emerald-50/30" };
                      return (
                        <div key={i} className={`rounded-xl border border-slate-100 border-l-4 p-3 ${priorityColors[priority] || "border-l-slate-300"}`}>
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">{type.replace(/_/g, " ")}</span>
                            <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-semibold ${priority === "high" ? "bg-red-100 text-red-600" : priority === "medium" ? "bg-amber-100 text-amber-600" : "bg-emerald-100 text-emerald-600"}`}>{priority}</span>
                          </div>
                          <p className="text-[13px] font-semibold text-slate-800 mb-1">{String((insight as Record<string, unknown>).title || "")}</p>
                          <p className="text-[11px] text-slate-500 leading-relaxed">{String((insight as Record<string, unknown>).summary || "")}</p>
                          {String((insight as Record<string, unknown>).recommendedAction || "") !== "" && (
                            <p className="mt-2 text-[11px] text-indigo-600 font-medium">→ {String((insight as Record<string, unknown>).recommendedAction)}</p>
                          )}
                        </div>
                      );
                    })}
                    <button onClick={generateInsights} className="text-[11px] text-indigo-500 hover:text-indigo-600 font-medium">Insights neu generieren</button>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
