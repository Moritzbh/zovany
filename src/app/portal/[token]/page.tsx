import { verifyPortalToken } from "@/lib/portal-auth";
import { headers } from "next/headers";
import { PortalLoginPage } from "./portal-login-page";
import { pickAgencyLogo } from "@/lib/utils";

export default async function PortalTokenPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  // Detect if accessed via white-label subdomain (header set by middleware)
  const headerList = await headers();
  const isSubdomain = !!headerList.get("x-portal-subdomain");

  const portalAccess = await verifyPortalToken(token);

  if (!portalAccess) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-center space-y-2">
          <h1 className="text-xl font-semibold text-slate-900">
            Ungültiger Link
          </h1>
          <p className="text-sm text-slate-500">
            Dieser Portal-Zugang ist nicht gültig oder wurde deaktiviert.
          </p>
        </div>
      </div>
    );
  }

  // Use the real token (important when accessed via subdomain)
  const realToken = portalAccess.token;

  const agency = portalAccess.client.agency;

  // Build list of portal users (without passwordHash)
  const portalUsers = portalAccess.users.map((u) => ({
    email: u.email,
    hasPassword: !!u.passwordHash,
  }));

  const logoForDark = pickAgencyLogo(agency.logo, agency.logoDark, "dark");
  const branding = {
    name: agency.name,
    logo: logoForDark?.src || null,
    logoNeedsInvert: logoForDark?.needsInvert || false,
    primaryColor: agency.primaryColor || "#6366F1",
    secondaryColor: agency.secondaryColor || "#0F172A",
    accentColor: agency.accentColor || "#06B6D4",
  };

  return (
    <PortalLoginPage
      token={realToken}
      portalUsers={portalUsers}
      branding={branding}
      isSubdomain={isSubdomain}
    />
  );
}
