/**
 * Links, die eine bestimmte Brand aktiv setzen und dann auf eine Seite weiterleiten.
 * Für Benachrichtigungen und E-Mails: der Empfänger landet immer auf der richtigen Brand,
 * egal welche gerade im Switcher gewählt ist. Rein, ohne Server-Abhängigkeiten, damit
 * Server und Browser dieselbe Funktion nutzen.
 */

export function brandLink(brandId: string, weiter: string = "/tagesreport"): string {
  return `/api/aktive-brand?brand=${encodeURIComponent(brandId)}&weiter=${encodeURIComponent(weiter)}`;
}

/** Ziel eines alten Kunden-Tabs (`/clients/<id>?tab=…`) in der Brand-Oberfläche. */
export function neuerPfadFuerKundenTab(tab: string | null | undefined): string {
  switch (tab) {
    case "settings":
    case "einstellungen":
      return "/brand";
    case "historie":
      return "/historie";
    case "kampagnen":
    case "creatives":
      return "/kampagnen-board";
    default:
      return "/tagesreport";
  }
}

/**
 * Übersetzt einen gespeicherten alten Link (`/clients/<id>…`) in einen Brand-Link.
 * Alles andere bleibt, wie es ist.
 */
export function modernisiereLink(link: string): string {
  const m = link.match(/^\/clients\/([^/?#]+)(?:\/[^?#]*)?(?:\?([^#]*))?/);
  if (!m || m[1] === "new") return link;
  const tab = new URLSearchParams(m[2] ?? "").get("tab");
  return brandLink(decodeURIComponent(m[1]), neuerPfadFuerKundenTab(tab));
}
