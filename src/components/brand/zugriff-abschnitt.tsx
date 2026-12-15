"use client";

/**
 * BRAND-EINSTELLUNGEN · Zugriff: wer an dieser Brand mitarbeitet.
 * Team der Agentur (sieht alle Brands, verwaltet unter Einstellungen › Team), Freigaben für einzelne Personen mit eigenem
 * Zovany-Konto (Kunde, Freelancer, Partner) mit Rolle Bearbeiten oder Ansehen, offene Einladungen.
 * Freigeben, Rolle ändern und Entziehen dürfen Admins der Agentur, der die Brand gehört. Gäste sehen, wer dabei ist, und
 * können ihre eigene Freigabe zurückgeben.
 */

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Rolle = "bearbeiten" | "ansehen";

interface Antwort {
  brand: { id: string; name: string };
  eigeneRolle: "agentur" | Rolle;
  darfVerwalten: boolean;
  ichBin: string;
  agentur: string | null;
  team: { id: string; name: string | null; email: string | null; admin: boolean }[];
  gaeste: { id: string; name: string | null; email: string | null; agentur: string | null; rolle: Rolle; seit: string }[];
  einladungen: { id: string; email: string; rolle: Rolle; createdAt: string; expiresAt: string }[];
}

const ROLLE_TEXT: Record<Rolle, string> = { bearbeiten: "Bearbeiten", ansehen: "Nur ansehen" };
const tag = (iso: string) => new Date(iso).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Berlin" });

async function json<T>(res: Response): Promise<T & { error?: string }> {
  return (await res.json().catch(() => ({}))) as T & { error?: string };
}

export function ZugriffAbschnitt({ clientId }: { clientId: string }) {
  const [d, setD] = useState<Antwort | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [rolle, setRolle] = useState<Rolle>("bearbeiten");
  const [laeuft, setLaeuft] = useState(false);

  const laden = useCallback(async () => {
    const res = await fetch(`/api/clients/${clientId}/freigaben`);
    const x = await json<Antwort>(res);
    if (!res.ok) setFehler(x.error ?? "Zugriffe konnten nicht geladen werden.");
    else {
      setFehler(null);
      setD(x);
    }
  }, [clientId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Laden beim Öffnen, Ergebnis kommt asynchron
    void laden();
  }, [laden]);

  async function freigeben(e: React.FormEvent) {
    e.preventDefault();
    const adresse = email.trim();
    if (!adresse) return;
    setLaeuft(true);
    const res = await fetch(`/api/clients/${clientId}/freigaben`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: adresse, rolle }) });
    const x = await json<{ versendet?: boolean; erneut?: boolean }>(res);
    setLaeuft(false);
    if (!res.ok) {
      toast.error(x.error ?? "Freigabe fehlgeschlagen.");
      return;
    }
    setEmail("");
    if (x.erneut === false) toast.success(`${adresse} ist schon eingeladen, eine neue Mail geht frühestens nach 6 Stunden raus`);
    else if (x.versendet === false) toast.warning(`Einladung angelegt, die E-Mail an ${adresse} ging aber nicht raus`);
    else toast.success(`Einladung an ${adresse} verschickt`);
    void laden();
  }

  async function rolleAendern(userId: string, neu: Rolle) {
    const res = await fetch(`/api/clients/${clientId}/freigaben`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId, rolle: neu }) });
    const x = await json<object>(res);
    if (!res.ok) toast.error(x.error ?? "Rolle nicht geändert.");
    void laden();
  }

  async function entfernen(q: string, text: string, eigene = false) {
    if (!window.confirm(text)) return;
    const res = await fetch(`/api/clients/${clientId}/freigaben?${q}`, { method: "DELETE" });
    const x = await json<object>(res);
    if (!res.ok) {
      toast.error(x.error ?? "Nicht entfernt.");
      return;
    }
    if (eigene) {
      window.location.href = "/tagesreport";
      return;
    }
    void laden();
  }

  if (fehler) return <p className="text-[13px] text-red-700">{fehler}</p>;
  if (!d)
    return (
      <p className="flex items-center gap-2 text-[13px] text-slate-500">
        <Loader2 className="size-4 animate-spin" aria-hidden /> Lade Zugriffe …
      </p>
    );

  const zeile = "flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5";

  return (
    <div className="space-y-6">
      {d.darfVerwalten && (
        <form onSubmit={freigeben} className="flex flex-wrap items-end gap-2">
          <label className="min-w-0 flex-1 basis-64">
            <span className="mb-1 block text-[12px] text-slate-600">E-Mail der Person</span>
            <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@kunde.de" autoComplete="off" />
          </label>
          <label>
            <span className="mb-1 block text-[12px] text-slate-600">Rechte</span>
            <select value={rolle} onChange={(e) => setRolle(e.target.value as Rolle)} className="h-9 rounded-md border border-slate-200 bg-white px-2 text-[13px] text-slate-800">
              <option value="bearbeiten">Bearbeiten</option>
              <option value="ansehen">Nur ansehen</option>
            </select>
          </label>
          <Button type="submit" disabled={laeuft} className="h-9">
            {laeuft && <Loader2 className="animate-spin" />} Freigeben
          </Button>
          <p className="basis-full text-[12px] text-slate-500">
            Die Person bekommt eine Einladung per E-Mail und nimmt sie mit ihrem Zovany-Konto an (oder legt kostenlos eins an). Danach steht {d.brand.name} oben links in ihrem Brand-Wechsler.
          </p>
        </form>
      )}

      <div>
        <h3 className="text-[13px] font-semibold text-slate-900">{d.eigeneRolle === "agentur" ? `Freigegeben für ${d.brand.name}` : "Deine Freigabe"}</h3>
        {d.gaeste.length || d.einladungen.length ? (
          <ul className="mt-1 divide-y divide-slate-100 border-y border-slate-100">
            {d.gaeste.map((g) => (
              <li key={g.id} className={zeile}>
                <span className="min-w-0">
                  <span className="block truncate text-[14px] text-slate-900">{g.name || g.email || "Unbekannt"}</span>
                  <span className="block truncate text-[12px] text-slate-500">
                    {[g.name ? g.email : null, g.agentur ? `Konto bei ${g.agentur}` : null, `seit ${tag(g.seit)}`].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  {d.darfVerwalten ? (
                    <select aria-label={`Rechte von ${g.name || g.email}`} value={g.rolle} onChange={(e) => void rolleAendern(g.id, e.target.value as Rolle)} className="h-8 rounded-md border border-slate-200 bg-white px-2 text-[13px]">
                      <option value="bearbeiten">Bearbeiten</option>
                      <option value="ansehen">Nur ansehen</option>
                    </select>
                  ) : (
                    <span className="text-[13px] text-slate-600">{ROLLE_TEXT[g.rolle]}</span>
                  )}
                  {(d.darfVerwalten || g.id === d.ichBin) && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 text-slate-600"
                      onClick={() => void entfernen(`userId=${encodeURIComponent(g.id)}`, g.id === d.ichBin ? `Deinen Zugriff auf ${d.brand.name} zurückgeben?` : `${g.name || g.email} den Zugriff auf ${d.brand.name} entziehen?`, g.id === d.ichBin)}
                    >
                      <X /> {g.id === d.ichBin ? "Zurückgeben" : "Entziehen"}
                    </Button>
                  )}
                </span>
              </li>
            ))}
            {d.einladungen.map((e) => (
              <li key={e.id} className={zeile}>
                <span className="min-w-0">
                  <span className="block truncate text-[14px] text-slate-900">{e.email}</span>
                  <span className="block text-[12px] text-slate-500">
                    eingeladen am {tag(e.createdAt)}, noch nicht angenommen, gilt bis {tag(e.expiresAt)}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="text-[13px] text-slate-600">{ROLLE_TEXT[e.rolle]}</span>
                  {d.darfVerwalten && (
                    <Button type="button" variant="ghost" size="sm" className="h-8 text-slate-600" onClick={() => void entfernen(`einladung=${encodeURIComponent(e.id)}`, `Einladung an ${e.email} zurückziehen?`)}>
                      <X /> Zurückziehen
                    </Button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-[13px] text-slate-500">Noch niemand außerhalb des Teams.</p>
        )}
      </div>

      {d.eigeneRolle !== "agentur" ? (
        <p className="text-[13px] text-slate-600">
          Die Brand gehört {d.agentur ?? "einer anderen Agentur"}. Deren Team arbeitet mit, Kommentare und Bewertungen tragen jeweils den Namen.
        </p>
      ) : (
      <div>
        <h3 className="flex flex-wrap items-baseline justify-between gap-2 text-[13px] font-semibold text-slate-900">
          Team der Agentur, sieht alle Brands
          {d.eigeneRolle === "agentur" && (
            <Link href="/settings?tab=team" className="text-[12px] font-normal text-slate-600 underline-offset-2 hover:underline">
              Team verwalten
            </Link>
          )}
        </h3>
        <ul className="mt-1 divide-y divide-slate-100 border-y border-slate-100">
          {d.team.map((t) => (
            <li key={t.id} className={zeile}>
              <span className="min-w-0">
                <span className="block truncate text-[14px] text-slate-900">{t.name || t.email || "Teammitglied"}</span>
                {t.email && t.name && <span className="block truncate text-[12px] text-slate-500">{t.email}</span>}
              </span>
              <span className="text-[13px] text-slate-600">{t.admin ? "Admin" : "Team"}</span>
            </li>
          ))}
        </ul>
      </div>
      )}
    </div>
  );
}
