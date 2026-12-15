import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { ALTE_OBERFLAECHE, CLIENT_PORTAL_ENABLED } from "@/config/features";

/**
 * Middleware — Hostname-based routing + Auth + Portal Subdomains
 *
 * Handles multiple domains in a single Vercel deployment:
 * - zovany.com / www.example.invalid → Landing page only (/, /legal/*, /login, /register)
 * - app.example.invalid → Full app (dashboard, clients, API, etc.)
 * - *.app.example.invalid → White-label portal subdomains (end-client access)
 * - Custom domains (agency-owned) → White-label portal (future)
 * - localhost → Full access (dev mode, supports ?d= for subdomain testing)
 *
 * This avoids needing two Vercel projects.
 *
 * Kundenportal ausgeblendet (CLIENT_PORTAL_ENABLED aus): Portal-Subdomains, Portal-Seiten
 * und die Portal-APIs der Agentur antworten mit 404.
 */

const PORTAL_BASE_DOMAIN = process.env.PORTAL_BASE_DOMAIN || "localhost";

/** Routes that are ALWAYS public (landing, legal, auth, portal, API, webhooks) */
const _PUBLIC_PATHS = [
  "/login",
  "/register",
  "/legal",
  "/api",
  "/portal",
  "/shopify",
  "/_next",
  "/favicon",
  "/manifest",
  "/robots",
  "/sitemap",
];

/** Portal paths that answer 404 while the client portal is switched off */
const PORTAL_ONLY_PATHS = [
  /^\/portal(\/|$)/,
  /^\/api\/portal(\/|$)/,
  /^\/api\/clients\/[^/]+\/portal(\/|$)/,
  /^\/api\/creatives\/request-approval(\/|$)/,
];

/** Routes that require authentication */
const AUTH_REQUIRED_PATHS = [
  "/dashboard",
  "/clients",
  "/campaigns",
  "/settings",
  "/onboarding",
  "/usage",
  "/admin",
];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hostname = request.headers.get("host") || "";

  if (process.env.ZOVANY_LOCAL_DB === "1") {
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(hostname)) return new NextResponse("Local demo only",{status:403});
    if (pathname.startsWith("/api/")) {
      const session = /^\/api\/auth\/(csrf|providers|session|signin|signout|callback\/credentials)$/.test(pathname);
      const read = request.method === "GET" && (/^\/api\/clients\/[^/]+\/(tagesreport|profitabilitaet|kampagnen-board|historie|testrunden|angles|creatives)$/.test(pathname) ||
        ["/api/stripe/status","/api/aktive-brand","/api/notifications","/api/onboarding/progress"].includes(pathname));
      if (!session && !read) return NextResponse.json({error:"Disabled in local demo"},{status:403});
    }
  }

  // ── Portal subdomain routing ──
  // Detect *.app.example.invalid subdomains and rewrite to /portal/[subdomain]
  // The [token] route handles both tokens and subdomains via verifyPortalToken()
  const portalSubdomain = extractPortalSubdomain(hostname, request);
  if (!CLIENT_PORTAL_ENABLED && (portalSubdomain || PORTAL_ONLY_PATHS.some((p) => p.test(pathname)))) {
    return new NextResponse("Nicht gefunden", { status: 404 });
  }
  if (portalSubdomain) {
    // API calls and static assets pass through
    if (pathname.startsWith("/api") || pathname.startsWith("/_next")) {
      return NextResponse.next();
    }

    // Rewrite to /portal/{subdomain}/... — the [token] route resolves both tokens and subdomains
    const url = request.nextUrl.clone();
    if (pathname === "/" || pathname === "") {
      url.pathname = `/portal/${portalSubdomain}`;
    } else if (pathname.startsWith("/dashboard")) {
      url.pathname = `/portal/${portalSubdomain}${pathname}`;
    } else {
      url.pathname = `/portal/${portalSubdomain}${pathname}`;
    }
    const response = NextResponse.rewrite(url);
    // Flag this as a subdomain request so components know to use clean paths
    response.headers.set("x-portal-subdomain", portalSubdomain);
    // Prevent Vercel CDN from caching static pages for portal subdomain requests
    response.headers.set("x-middleware-cache", "no-cache");
    response.headers.set("cache-control", "no-store, must-revalidate");
    return response;
  }

  // ── Hostname-based routing ──
  // If this is the marketing domain (zovany.com / www.example.invalid),
  // only allow landing page + public paths.
  // The app domain (app.example.invalid) gets full access.
  const isMarketingDomain =
    hostname === "zovany.invalid" ||
    hostname === "www.zovany.invalid";

  const isAppDomain =
    hostname === "app.zovany.invalid" || // Exact match only — subdomains are portal
    hostname.startsWith("localhost") ||
    hostname.startsWith("127.0.0.1") ||
    hostname.includes("vercel.app"); // Preview deployments

  if (isMarketingDomain) {
    // On marketing domain: only serve landing page, legal pages, and static assets.
    // Login/Register MUST happen on app.example.invalid (where NEXTAUTH_URL points).
    // Legal pages live in the (legal) route group — the parentheses are stripped
    // from the URL by Next.js, so each page is reachable at its bare slug
    // (e.g. /impressum, /datenschutz). They MUST be allowed on the marketing
    // domain so external crawlers (Meta business verification, Google) can
    // reach them without cross-subdomain redirects.
    const isLegalPage =
      pathname === "/impressum" ||
      pathname === "/datenschutz" ||
      pathname === "/agb" ||
      pathname === "/widerruf" ||
      pathname === "/cookies" ||
      pathname === "/data-deletion";

    const allowedOnMarketing =
      pathname === "/" ||
      pathname.startsWith("/legal") ||
      isLegalPage ||
      pathname.startsWith("/_next") ||
      pathname.startsWith("/favicon") ||
      pathname.startsWith("/manifest") ||
      pathname.startsWith("/robots") ||
      pathname.startsWith("/sitemap");

    if (!allowedOnMarketing) {
      // Redirect everything else (including /login, /register, /dashboard) to app domain
      const appUrl = new URL(pathname, "http://127.0.0.1:3194");
      appUrl.search = request.nextUrl.search;
      return NextResponse.redirect(appUrl, 302);
    }

    return NextResponse.next();
  }

  // `/?landing` zeigt die Landingpage auch auf App- und Vorschau-Domains (zum Ansehen vor dem Livegang).
  if (isAppDomain && pathname === "/" && !request.nextUrl.searchParams.has("landing")) {
    // On app domain, redirect root to dashboard
    const dashboardUrl = new URL(ALTE_OBERFLAECHE ? "/dashboard" : "/tagesreport", request.url);
    return NextResponse.redirect(dashboardUrl);
  }

  // ── Auth check for protected routes ──
  const isProtectedRoute = AUTH_REQUIRED_PATHS.some((p) =>
    pathname.startsWith(p)
  );

  if (!isProtectedRoute) {
    return NextResponse.next();
  }

  // NextAuth v5 (authjs) uses different cookie names on HTTPS vs HTTP
  const sessionToken =
    request.cookies.get("__Secure-authjs.session-token")?.value ??
    request.cookies.get("authjs.session-token")?.value;

  if (!sessionToken) {
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

/**
 * Extract portal subdomain from hostname.
 * Returns the subdomain part if this is a portal domain, null otherwise.
 *
 * Production: "kunde-agentur.app.example.invalid" → "kunde-agentur"
 * Custom domain: "portal.meineagentur.de" → looked up from DB (future)
 * Dev: localhost with ?d=kunde-agentur → "kunde-agentur"
 */
function extractPortalSubdomain(
  hostname: string,
  request: NextRequest
): string | null {
  // Production: *.app.example.invalid (but NOT app.example.invalid itself)
  if (hostname.endsWith(`.${PORTAL_BASE_DOMAIN}`)) {
    const subdomain = hostname.replace(`.${PORTAL_BASE_DOMAIN}`, "");
    // Must have a subdomain, ignore www
    if (subdomain && subdomain !== "www") {
      return subdomain;
    }
  }

  return null;
}

export const config = {
  matcher: [
    /*
     * Match all paths except static files.
     * Required for hostname-based routing to work.
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff|woff2|ttf|eot|mp4|webm|mov)$).*)",
  ],
};
