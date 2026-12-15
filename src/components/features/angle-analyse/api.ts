/** Angle-Analyse: Aufrufe der API nach dem Vertrag in `src/types/angle-analyse.ts`. */

import type {
  AngleAnalyse,
  KatalogEingabe,
  KatalogEintrag,
  ZuordnungUebernahme,
  ZuordnungVorschlag,
} from "@/types/angle-analyse";

async function anfrage<T>(url: string, fehlerText: string, methode = "GET", body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: methode,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error(fehlerText);
  }
  const d = await res.json().catch(() => null);
  if (!res.ok) throw new Error((d && typeof d.error === "string" && d.error) || fehlerText);
  return d as T;
}

const basis = (clientId: string) => `/api/clients/${clientId}/angle-analyse`;

export const angleApi = {
  analyse: (clientId: string, tage: number, neu = false) =>
    anfrage<AngleAnalyse>(`${basis(clientId)}?tage=${tage}${neu ? "&neu=1" : ""}`, "Die Angle-Analyse konnte nicht geladen werden"),
  katalog: (clientId: string) =>
    anfrage<{ katalog: KatalogEintrag[] }>(`${basis(clientId)}/katalog`, "Der Katalog konnte nicht geladen werden"),
  anlegen: (clientId: string, e: KatalogEingabe) =>
    anfrage<KatalogEintrag>(`${basis(clientId)}/katalog`, "Der Angle konnte nicht angelegt werden", "POST", e),
  aendern: (clientId: string, eid: string, e: KatalogEingabe) =>
    anfrage<KatalogEintrag>(`${basis(clientId)}/katalog/${encodeURIComponent(eid)}`, "Der Angle konnte nicht gespeichert werden", "PUT", e),
  loeschen: (clientId: string, eid: string) =>
    anfrage<{ ok: true }>(`${basis(clientId)}/katalog/${encodeURIComponent(eid)}`, "Der Angle konnte nicht gelöscht werden", "DELETE"),
  vorschlag: (clientId: string, tage: number) =>
    anfrage<ZuordnungVorschlag>(`${basis(clientId)}/vorschlag`, "Der Vorschlag konnte nicht erstellt werden", "POST", { tage }),
  uebernehmen: (clientId: string, u: ZuordnungUebernahme) =>
    anfrage<{ angles: number; anzeigen: number }>(`${basis(clientId)}/uebernehmen`, "Die Zuordnung konnte nicht gespeichert werden", "POST", u),
  anzeige: (clientId: string, adId: string, angle: string | null) =>
    anfrage<{ ok: true }>(`${basis(clientId)}/anzeige/${encodeURIComponent(adId)}`, "Die Anzeige konnte nicht verschoben werden", "PUT", { angle }),
};
