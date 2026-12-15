import type { Metadata } from "next";
import localFont from "next/font/local";
import { Toaster } from "@/components/ui/sonner";
import { CookieConsent } from "@/components/cookie-consent";
import "./globals.css";

/*
 * Schriften liegen lokal (variable Schriften, nur lateinisch, aus @fontsource-variable). Seit 02.10.2026 liefert Google
 * Fonts manchen Build-Servern Links der Form /l/font?kit=…, an denen der Turbopack-Build scheitert. Lokal hängt der
 * Build nicht mehr an Google, und die Seiten laden keine Schrift von fremden Servern.
 */
const plusJakarta = localFont({ variable: "--font-heading", src: "./fonts/plus-jakarta-sans-latin-wght-normal.woff2", weight: "200 800", display: "swap" });
const inter = localFont({ variable: "--font-sans", src: "./fonts/inter-latin-wght-normal.woff2", weight: "100 900", display: "swap" });

/* App-Schriften: Oberfläche, Zahlen, Lesetext (Morgenbrief) */
const plexSans = localFont({ variable: "--font-app", src: "./fonts/ibm-plex-sans-latin-wght-normal.woff2", weight: "100 700", display: "swap" });
const jetbrainsMono = localFont({ variable: "--font-mono", src: "./fonts/jetbrains-mono-latin-wght-normal.woff2", weight: "100 800", display: "swap" });
const newsreader = localFont({ variable: "--font-serif", src: "./fonts/newsreader-latin-wght-normal.woff2", weight: "200 800", display: "swap" });

export const metadata: Metadata = {
  title: "Zovany: Alles für profitable Ads, eine App für dich und deinen AI-Agenten",
  description:
    "Zovany rechnet Meta und Shopify zu einem Bild zusammen: Deckungsbeitrag je Anzeige, Angles, Creatives und Zielseiten. Du liest es in der Oberfläche, dein AI-Agent liest dieselben Zahlen über den Claude-Connector.",
  metadataBase: new URL("http://127.0.0.1:3194"),
  openGraph: {
    title: "Zovany: Alles für profitable Ads, eine App für dich und deinen AI-Agenten",
    description: "Performance-Software für E-Com-Brands auf Meta: Gewinn je Anzeige in der Oberfläche, dieselben Zahlen für deinen AI-Agenten.",
    url: "http://127.0.0.1:3194",
    siteName: "zovany",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "Zovany: Alles für profitable Ads, eine App für dich und deinen AI-Agenten",
      },
    ],
    locale: "de_DE",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Zovany: Alles für profitable Ads, eine App für dich und deinen AI-Agenten",
    description: "Gewinn je Anzeige in der Oberfläche, dieselben Zahlen für deinen AI-Agenten.",
    images: ["/og-image.png"],
  },
  icons: {
    icon: "/icon.png",
    apple: "/apple-icon.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="de" suppressHydrationWarning>
      <body
        className={`${plusJakarta.variable} ${inter.variable} ${plexSans.variable} ${jetbrainsMono.variable} ${newsreader.variable} antialiased`}
        suppressHydrationWarning
      >
        {children}
        <Toaster />
        {process.env.NEXT_PUBLIC_ZOVANY_DEMO !== "1" && <CookieConsent />}
      </body>
    </html>
  );
}
