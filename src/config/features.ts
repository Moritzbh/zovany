/**
 * Schalter für Bereiche, die bewusst ausgeblendet, aber nicht gelöscht sind.
 */

/**
 * Kundenportal (White Label): Endkunden einer Agentur sehen Creatives, Kalender und
 * Reports und geben Creatives frei. Seit dem E-Com-Fokus (09/2026) ausgeblendet:
 * keine Einstiege im Interface, Portal-Routen antworten mit 404, und die Freigabe der
 * Agentur ist die endgültige Freigabe (sonst bliebe jedes Creative bei „wartet auf
 * Kunde“ hängen).
 *
 * Wieder einschalten: NEXT_PUBLIC_CLIENT_PORTAL_ENABLED=true setzen und neu bauen
 * (der Wert wird beim Build eingesetzt, gilt für Server, Middleware und Browser).
 */
export const CLIENT_PORTAL_ENABLED =
  process.env.NEXT_PUBLIC_CLIENT_PORTAL_ENABLED === "true";

/**
 * Alte Agentur-Oberfläche: Dashboard, Kundenliste mit Phasen (Analyse, Strategie, Creatives, Kalender,
 * Kampagnen, Auswertung), Brain, Kampagnen, Auswertung, KI-Report, Brain-Chat. Seit dem Brand-Fokus
 * (29.09.2026) ausgeblendet: die App arbeitet immer auf EINER Brand, gewählt oben im Brand-Switcher.
 * Die Routen leiten auf den Tagesreport um, der Code bleibt.
 *
 * Wieder einschalten: NEXT_PUBLIC_ALTE_OBERFLAECHE=true setzen und neu bauen.
 */
export const ALTE_OBERFLAECHE = process.env.NEXT_PUBLIC_ALTE_OBERFLAECHE === "true";
