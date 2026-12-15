"use client";

import { useEffect, useState, useRef } from "react";
import { onClientChange } from "@/components/layout/header";
import {
  MessageSquare,
  Send,
  Loader2,
  User,
  Bot,
  Coins,
} from "lucide-react";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Strip markdown artifacts from AI responses for clean plain-text display */
function cleanMarkdown(text: string): string {
  return text
    // Remove bold markers: **text** → text
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    // Remove italic markers: *text* → text
    .replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, "$1")
    // Remove heading markers: ## text → text
    .replace(/^#{1,4}\s*/gm, "")
    // Remove code block markers
    .replace(/```[a-z]*\n?/g, "")
    // Remove inline code markers: `text` → text
    .replace(/`([^`]+)`/g, "$1")
    // Clean up emoji bullets that look odd (keep emojis, just normalize spacing)
    .replace(/^(\s*)([-•])\s*/gm, "$1- ");
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface ClientInfo {
  id: string;
  name: string;
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  creditsUsed?: number;
  sourceBlocks?: string[];
}

const MODES = [
  { key: "general", label: "Allgemein" },
  { key: "strategy", label: "Strategie" },
  { key: "creative", label: "Creative" },
  { key: "performance", label: "Performance" },
  { key: "report", label: "Report" },
  { key: "insights", label: "Insights" },
] as const;

type Mode = (typeof MODES)[number]["key"];

// ---------------------------------------------------------------------------
// Main Page
// ---------------------------------------------------------------------------

export default function BrainChatPage() {
  const [clients, setClients] = useState<ClientInfo[]>([]);
  const [selectedClientId, setSelectedClientId] = useState<string>("");
  const [mode, setMode] = useState<Mode>("general");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Listen to header client selector
  useEffect(() => {
    const unsub = onClientChange((clientId) => {
      if (clientId) setSelectedClientId(clientId);
    });
    return unsub;
  }, []);

  // Fetch clients
  useEffect(() => {
    fetch("/api/clients")
      .then((res) => res.json())
      .then((data) => {
        if (data.clients) setClients(data.clients);
      })
      .catch(() => {});
  }, []);

  // Auto-scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Reset conversation when client changes
  useEffect(() => {
    setMessages([]);
    setConversationId(null);
  }, [selectedClientId]);

  const sendMessage = async () => {
    if (!input.trim() || !selectedClientId || loading) return;

    const userMessage = input.trim();
    setInput("");
    setMessages((prev) => [...prev, { role: "user", content: userMessage }]);
    setLoading(true);

    try {
      const res = await fetch("/api/brain/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId: selectedClientId,
          message: userMessage,
          mode,
          conversationId,
        }),
      });
      const data = await res.json();
      if (data.error) {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: `Fehler: ${data.error}` },
        ]);
      } else {
        if (data.conversationId) setConversationId(data.conversationId);
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: data.response,
            creditsUsed: data.creditsUsed,
            sourceBlocks: data.sourceBlocks,
          },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: "Verbindungsfehler. Bitte versuche es erneut." },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const _selectedClient = clients.find((c) => c.id === selectedClientId);

  return (
    <div className="flex flex-col h-[calc(100vh-80px)] animate-in fade-in duration-500">
      {/* Header */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#0F172A] via-[#1E293B] to-[#0F172A] p-6 mb-6">
        <div
          className="absolute top-0 right-0 w-64 h-64 rounded-full opacity-[0.08]"
          style={{ background: "radial-gradient(circle, #6366F1, transparent 70%)", transform: "translate(20%, -40%)" }}
        />
        <div
          className="absolute bottom-0 left-1/3 w-48 h-48 rounded-full opacity-[0.06]"
          style={{ background: "radial-gradient(circle, #F97316, transparent 70%)", transform: "translate(0, 40%)" }}
        />
        <div className="relative">
          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-white/40 mb-2">
            Brain Chat
          </p>
          <h1 className="text-[26px] font-bold tracking-tight text-white">
            KI-Assistent
          </h1>
          <p className="mt-1 text-[13px] text-white/50">
            Stelle Fragen zu deinen Kunden, Strategien und Performance
          </p>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 mb-4">
        {/* Client Selector */}
        <select
          value={selectedClientId}
          onChange={(e) => setSelectedClientId(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-[13px] font-medium text-slate-700 shadow-sm hover:bg-slate-50 transition-colors min-w-[220px] cursor-pointer"
        >
          <option value="">Kunde auswählen...</option>
          {clients.map((client) => (
            <option key={client.id} value={client.id}>
              {client.name}
            </option>
          ))}
        </select>

        {/* Mode Selector Pills */}
        <div className="flex items-center gap-1 flex-wrap">
          {MODES.map((m) => (
            <button
              key={m.key}
              onClick={() => setMode(m.key)}
              className={`rounded-lg px-3 py-1.5 text-[12px] font-medium transition-all ${
                mode === m.key
                  ? "bg-gradient-to-r from-orange-500 to-amber-500 text-white shadow-sm"
                  : "bg-white border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-700"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Chat Messages Area */}
      <div className="flex-1 bg-white rounded-[24px] shadow-sm border border-slate-100 flex flex-col min-h-0 overflow-hidden">
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {messages.length === 0 && !loading && (
            <div className="flex flex-col items-center justify-center h-full text-center py-12">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-50 mb-4">
                <MessageSquare className="h-6 w-6 text-slate-300" />
              </div>
              <p className="text-[14px] font-semibold text-slate-600">
                {selectedClientId ? "Stelle eine Frage" : "Wähle zuerst einen Kunden"}
              </p>
              <p className="text-[12px] text-slate-400 mt-1 max-w-xs">
                {selectedClientId
                  ? "Frage nach Strategien, Performance-Daten, Creative-Ideen oder erhalte Empfehlungen."
                  : "Wähle oben einen Kunden aus, um den Chat zu starten."}
              </p>
            </div>
          )}

          {messages.map((msg, i) => (
            <div
              key={i}
              className={`flex items-start gap-3 ${msg.role === "user" ? "flex-row-reverse" : ""}`}
            >
              {/* Avatar */}
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                  msg.role === "user"
                    ? "bg-gradient-to-br from-indigo-500 to-violet-500"
                    : "bg-gradient-to-br from-orange-500 to-amber-500"
                }`}
              >
                {msg.role === "user" ? (
                  <User className="h-4 w-4 text-white" />
                ) : (
                  <Bot className="h-4 w-4 text-white" />
                )}
              </div>

              {/* Message Bubble */}
              <div
                className={`max-w-[75%] rounded-2xl px-4 py-3 ${
                  msg.role === "user"
                    ? "bg-gradient-to-br from-indigo-500 to-violet-500 text-white"
                    : "bg-slate-50 text-slate-700 border border-slate-100"
                }`}
              >
                <p className="text-[13px] leading-relaxed whitespace-pre-wrap">
                  {msg.role === "assistant" ? cleanMarkdown(msg.content) : msg.content}
                </p>

                {/* Source blocks & credits for assistant messages */}
                {msg.role === "assistant" && (
                  <div className="mt-2 flex items-center gap-2 flex-wrap">
                    {msg.sourceBlocks?.map((block, j) => (
                      <span
                        key={j}
                        className="rounded-md bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-medium text-slate-500"
                      >
                        {block}
                      </span>
                    ))}
                    {msg.creditsUsed !== undefined && msg.creditsUsed > 0 && (
                      <span className="flex items-center gap-1 text-[10px] text-slate-400 ml-auto">
                        <Coins className="h-3 w-3" />
                        {msg.creditsUsed} Credits
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}

          {/* Loading indicator */}
          {loading && (
            <div className="flex items-start gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-amber-500">
                <Bot className="h-4 w-4 text-white" />
              </div>
              <div className="rounded-2xl bg-slate-50 border border-slate-100 px-4 py-3">
                <div className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 text-orange-400 animate-spin" />
                  <span className="text-[13px] text-slate-400">Denkt nach...</span>
                </div>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input Area */}
        <div className="border-t border-slate-100 p-4">
          <div className="flex items-center gap-3">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                selectedClientId
                  ? "Schreibe eine Nachricht..."
                  : "Wähle zuerst einen Kunden aus"
              }
              disabled={!selectedClientId || loading}
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-[13px] text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-400 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
            />
            <button
              onClick={sendMessage}
              disabled={!input.trim() || !selectedClientId || loading}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 text-white shadow-sm transition-all hover:shadow-md hover:brightness-105 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
