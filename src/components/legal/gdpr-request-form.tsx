"use client";

import { useState } from "react";
import { Loader2, CheckCircle2, Send } from "lucide-react";

const REQUEST_TYPES = [
  { value: "AUSKUNFT", label: "Auskunft (Art. 15) — Welche Daten werden über mich gespeichert?" },
  { value: "BERICHTIGUNG", label: "Berichtigung (Art. 16) — Korrektur unrichtiger Daten" },
  { value: "LOESCHUNG", label: "Löschung (Art. 17) — Löschung meiner Daten" },
  { value: "EINSCHRAENKUNG", label: "Einschränkung (Art. 18) — Verarbeitung einschränken" },
  { value: "DATENEXPORT", label: "Datenexport (Art. 20) — Export meiner Daten" },
  { value: "WIDERSPRUCH", label: "Widerspruch (Art. 21) — Widerspruch gegen Verarbeitung" },
];

export function GdprRequestForm() {
  const [type, setType] = useState("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch("/api/gdpr-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, email, name, description }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Anfrage fehlgeschlagen");
      }

      setSuccess(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ein Fehler ist aufgetreten");
    } finally {
      setLoading(false);
    }
  }

  if (success) {
    return (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-5 text-center">
        <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-500 mb-3" />
        <p className="text-[14px] font-semibold text-emerald-800">
          Ihre Anfrage wurde erfolgreich eingereicht.
        </p>
        <p className="mt-1.5 text-[13px] text-emerald-600">
          Wir werden Ihre Anfrage innerhalb von 30 Tagen bearbeiten und Sie per E-Mail informieren.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="rounded-xl border border-slate-200 bg-slate-50/50 p-5 space-y-4">
      <p className="text-[13px] font-semibold text-slate-700">
        DSGVO-Anfrage stellen
      </p>

      {error && (
        <div className="rounded-lg bg-red-50 border border-red-100 px-3 py-2 text-[13px] text-red-600">
          {error}
        </div>
      )}

      <div>
        <label htmlFor="gdpr-type" className="block text-[12px] font-medium text-slate-600 mb-1">
          Art der Anfrage *
        </label>
        <select
          id="gdpr-type"
          value={type}
          onChange={(e) => setType(e.target.value)}
          required
          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px] text-slate-700 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 outline-none"
        >
          <option value="">Bitte wählen...</option>
          {REQUEST_TYPES.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor="gdpr-email" className="block text-[12px] font-medium text-slate-600 mb-1">
            E-Mail-Adresse *
          </label>
          <input
            id="gdpr-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            placeholder="ihre@email.de"
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px] placeholder:text-slate-400 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 outline-none"
          />
        </div>
        <div>
          <label htmlFor="gdpr-name" className="block text-[12px] font-medium text-slate-600 mb-1">
            Name (optional)
          </label>
          <input
            id="gdpr-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ihr Name"
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px] placeholder:text-slate-400 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 outline-none"
          />
        </div>
      </div>

      <div>
        <label htmlFor="gdpr-desc" className="block text-[12px] font-medium text-slate-600 mb-1">
          Beschreibung (optional)
        </label>
        <textarea
          id="gdpr-desc"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Beschreiben Sie Ihr Anliegen..."
          rows={3}
          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px] placeholder:text-slate-400 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 outline-none resize-none"
        />
      </div>

      <button
        type="submit"
        disabled={loading || !type || !email}
        className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-[13px] font-medium text-white hover:bg-slate-800 transition-colors disabled:opacity-50"
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Send className="h-3.5 w-3.5" />
        )}
        Anfrage absenden
      </button>

      <p className="text-[11px] text-slate-400">
        Wir bearbeiten Ihre Anfrage innerhalb von 30 Tagen (Art. 12 Abs. 3 DSGVO).
        Zur Identitätsprüfung kann eine Rückfrage erforderlich sein.
      </p>
    </form>
  );
}
