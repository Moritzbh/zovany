import type { NextConfig } from "next";

// Brand-Fokus (29.09.2026): alte Agentur-Seiten leiten auf den Tagesreport, solange der Schalter aus ist
const ALTE_OBERFLAECHE = process.env.NEXT_PUBLIC_ALTE_OBERFLAECHE === "true";
const ALTE_SEITEN = ["/dashboard", "/clients", "/brain/:path*", "/brain-chat", "/campaigns", "/campaigns/:id", "/auswertung", "/report"];

/** Alte Kunden-Adressen: Brand setzen und auf die passende neue Seite springen */
const KUNDEN_UMLEITUNGEN = [
  { source: "/clients/new", destination: "/brand/neu", permanent: false },
  ...[
    ["settings", "/brand"],
    ["einstellungen", "/brand"],
    ["historie", "/historie"],
    ["kampagnen", "/kampagnen-board"],
    ["creatives", "/kampagnen-board"],
  ].map(([tab, ziel]) => ({
    source: "/clients/:id",
    has: [{ type: "query" as const, key: "tab", value: tab }],
    destination: `/api/aktive-brand?brand=:id&weiter=${encodeURIComponent(ziel)}`,
    permanent: false,
  })),
  { source: "/clients/:id/:rest*", destination: "/api/aktive-brand?brand=:id&weiter=%2Ftagesreport", permanent: false },
];

/**
 * Live-Ansicht der Seiten-Analyse: das bereinigte Dokument des Shops wird von Zovany selbst in ein iframe ohne Skripte
 * eingebettet. Die Route setzt ihre eigene Content-Security-Policy (nichts wird ausgeführt, nichts gesendet) und
 * erlaubt das Einbetten nur von derselben Herkunft. Die Kopfzeilen der App (Einbetten verboten, CSP der App) gelten
 * für sie deshalb nicht, alle übrigen Sicherheits-Kopfzeilen schon.
 */
const LIVE_ANSICHT = "api/clients/[^/]+/seiten-analyse/live";
const KOPF_IMMER = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-DNS-Prefetch-Control", value: "on" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
];

const nextConfig: NextConfig = {
  async redirects() {
    if (ALTE_OBERFLAECHE) return [];
    return [...KUNDEN_UMLEITUNGEN, ...ALTE_SEITEN.map((source) => ({ source, destination: "/tagesreport", permanent: false }))];
  },
  async headers() {
    return [
      { source: `/(${LIVE_ANSICHT})`, headers: KOPF_IMMER },
      {
        source: `/((?!(?:${LIVE_ANSICHT})$).*)`,
        headers: [
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "X-DNS-Prefetch-Control",
            value: "on",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), interest-cohort=()",
          },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://js.stripe.com https://vercel.live https://*.vercel.live",
              "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
              "font-src 'self' https://fonts.gstatic.com data:",
              "img-src 'self' data: blob: https: http:",
              // Videos: Blob-Kopien (Meta-Import, Produktion), Meta-CDN (Quelle vor der Kopie), KnightVision (fertige Videos)
              "media-src 'self' data: blob: https://*.public.blob.vercel-storage.com https://*.fbcdn.net https://knightvision.tech",
              "connect-src 'self' https://api.stripe.com https://*.neon.tech https://*.googleapis.com https://generativelanguage.googleapis.com https://vercel.live https://*.vercel.live wss://*.vercel.live https://api.manus.im https://api.nanobanana.com https://*.pusher.com wss://*.pusher.com",
              "frame-src 'self' https://js.stripe.com https://vercel.live https://business.facebook.com https://www.facebook.com", // Meta-Anzeigenvorschau (Historie)
              "frame-ancestors 'none'",
              "base-uri 'self'",
              "form-action 'self'",
              "object-src 'none'",
            ].join("; "),
          },
        ],
      },
      // Geteilte Links: der Token steht im Pfad, er soll nie als Referrer an fremde Seiten gehen
      { source: "/geteilt/:path*", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
    ];
  },
};

export default nextConfig;
