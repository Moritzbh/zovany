"use client";

/**
 * Slack verbinden: Webhook-Adresse aus Slack einfügen, Zovany prüft sie mit einer Nachricht. Danach die Routinen an- und
 * ausschalten, eine Testnachricht schicken oder trennen. Die Adresse wird nie wieder angezeigt, nur ihre letzten Zeichen.
 */

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { SlackStatus } from "./typen";

export function SlackVerbinden({ clientId, status, onGeaendert }: { clientId: string; status: SlackStatus | null; onGeaendert: () => void }) {
  const [webhook, setWebhook] = useState("");
  const [laeuft, setLaeuft] = useState<string | null>(null);
  const url = `/api/clients/${clientId}/slack`;

  async function anfrage(was: string, init: RequestInit, erfolg: string) {
    setLaeuft(was);
    try {
      const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json" } });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "Das hat nicht geklappt.");
      toast.success(erfolg);
      // Nur nach dem Speichern der Adresse leeren, sonst verschwindet eine eingetippte Adresse beim Umschalten einer Routine
      if (was === "speichern") setWebhook("");
      onGeaendert();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Das hat nicht geklappt.");
    } finally {
      setLaeuft(null);
    }
  }

  const verbunden = !!status?.verbunden;
  return (
    <div className="space-y-4">
      <p className="max-w-[75ch] text-[13px] text-slate-500">
        Zovany schickt jeden Morgen den Morgenbrief und meldet Creatives, die neu Winner geworden sind oder ermüden. Dafür in Slack eine App mit „Incoming Webhooks“ anlegen,
        einen Kanal wählen und die Adresse hier einfügen. Zovany kann damit nur in diesen einen Kanal schreiben, nichts lesen.
      </p>
      <form
        className="flex max-w-xl flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void anfrage("speichern", { method: "PUT", body: JSON.stringify({ webhook }) }, verbunden ? "Neue Adresse gespeichert" : "Slack verbunden, Testnachricht ist unterwegs");
        }}
      >
        <div className="min-w-[260px] flex-1 space-y-1.5">
          <Label htmlFor="slack-webhook">{verbunden ? `Neue Webhook-Adresse (jetzt: …${status?.webhookEnde})` : "Webhook-Adresse"}</Label>
          <Input id="slack-webhook" type="url" inputMode="url" autoComplete="off" placeholder="https://hooks.slack.com/services/…" value={webhook} onChange={(e) => setWebhook(e.target.value)} />
        </div>
        <Button type="submit" size="sm" className="h-9" disabled={!webhook.trim() || laeuft !== null}>
          {laeuft === "speichern" ? "Prüfe …" : verbunden ? "Adresse ersetzen" : "Slack verbinden"}
        </Button>
      </form>

      {verbunden && status && (
        <>
          <fieldset className="space-y-2">
            <legend className="text-[13px] font-semibold text-slate-700">Routinen</legend>
            {(
              [
                ["morgenbrief", "Morgenbrief jeden Morgen", "Kurzfassung, Warnungen und das Wichtigste aus der Auswertung von gestern."],
                ["winnerAlarm", "Neue Winner melden", "Sobald ein Creative die Winner-Schwelle des Kontos erreicht, einmal je Creative."],
                ["ermuedungAlarm", "Ermüdung melden", "Wenn bei einem aktiven Creative die Link-CTR um mindestens 20 % fällt und der CPC um mindestens 20 % steigt (7 Tage gegen die 7 davor), einmal je Ermüdungsphase."],
              ] as const
            ).map(([feld, titel, text]) => (
              <label key={feld} className="flex cursor-pointer items-start gap-2.5 text-[13px] text-slate-800">
                <input
                  type="checkbox"
                  checked={status[feld]}
                  disabled={laeuft !== null}
                  onChange={(e) => void anfrage(feld, { method: "PUT", body: JSON.stringify({ [feld]: e.target.checked }) }, "Gespeichert")}
                  className="mt-0.5 h-4 w-4 accent-slate-900"
                />
                <span>
                  {titel}
                  <span className="block text-[12px] text-slate-500">{text}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="outline" disabled={laeuft !== null} onClick={() => void anfrage("test", { method: "POST" }, "Testnachricht gesendet")}>
              {laeuft === "test" ? "Sende …" : "Testnachricht senden"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-red-600 hover:text-red-700"
              disabled={laeuft !== null}
              onClick={() => {
                if (confirm("Slack trennen? Die Webhook-Adresse wird gelöscht, es kommen keine Nachrichten mehr.")) void anfrage("trennen", { method: "DELETE" }, "Slack getrennt");
              }}
            >
              Slack trennen
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
