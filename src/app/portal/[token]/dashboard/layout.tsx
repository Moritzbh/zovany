import { verifyPortalToken } from "@/lib/portal-auth";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { PortalDashboardShell } from "./portal-dashboard-shell";

export default async function PortalDashboardLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  // Detect if accessed via white-label subdomain (header set by middleware)
  const headerList = await headers();
  const isSubdomain = !!headerList.get("x-portal-subdomain");

  const portalAccess = await verifyPortalToken(token);
  if (!portalAccess) {
    redirect(`/portal/${token}`);
  }

  // Use the real token for API calls (subdomain may differ from token)
  const realToken = portalAccess.token;

  const agency = portalAccess.client.agency;

  const cssVars = {
    "--portal-primary": agency.primaryColor || "#6366F1",
    "--portal-secondary": agency.secondaryColor || "#0F172A",
    "--portal-accent": agency.accentColor || "#06B6D4",
  } as React.CSSProperties;

  return (
    <div style={cssVars}>
      <PortalDashboardShell token={realToken} isSubdomain={isSubdomain}>
        {children}
      </PortalDashboardShell>
    </div>
  );
}
