import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { SessionProvider } from "@/components/layout/session-provider";
import { Sidebar } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";
import { CreditWarning } from "@/components/paywall/credit-warning";
import { EmailVerificationGate } from "@/components/auth/email-verification-gate";
import { AIPanel } from "@/components/ai/ai-panel";
import { OnboardingChecklist } from "@/components/onboarding/onboarding-checklist";
import { TourProvider } from "@/components/onboarding/tour-provider";
import { OnboardingSurveyWatcher } from "@/components/onboarding/onboarding-survey-watcher";
import { BrandProvider } from "@/components/layout/brand-provider";
import { aktiveBrandAusCookie, ladeBrands } from "@/lib/aktive-brand";
import { MobileNavProvider } from "@/components/layout/mobile-nav";
import { InhaltBreite } from "@/components/layout/inhalt-breite";
import { AppTheme } from "@/components/flaeche/theme-provider";
import { FlaechenMain } from "@/components/flaeche/flaechen-main";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  const onboardingCompleted = (session.user as unknown as { onboardingCompleted?: boolean }).onboardingCompleted;

  if (!onboardingCompleted) {
    redirect("/onboarding");
  }

  const emailVerified = (session.user as unknown as { emailVerified?: boolean }).emailVerified;

  if (!emailVerified) {
    return (
      <SessionProvider>
        <EmailVerificationGate email={session.user.email || ""} />
      </SessionProvider>
    );
  }

  // Fetch agency credit data for the warning banner
  const agencyId = (session.user as unknown as { agencyId?: string }).agencyId;
  let creditData: { balanceCents: number; monthlyCredits: number; plan: string } | null = null;
  if (agencyId) {
    const agency = await prisma.agency.findUnique({
      where: { id: agencyId },
      select: { balanceCents: true, monthlyCredits: true, subscriptionPlan: true },
    });
    if (agency) {
      creditData = {
        balanceCents: agency.balanceCents,
        monthlyCredits: agency.monthlyCredits,
        plan: agency.subscriptionPlan,
      };
    }
  }

  // Aktive Brand: gilt für jede Seite, gewählt oben im Brand-Switcher
  const userId = (session.user as unknown as { id?: string }).id;
  const brands = agencyId && userId ? await ladeBrands({ id: userId, agencyId }) : [];
  const aktiveBrand = await aktiveBrandAusCookie(brands);

  return (
    <AppTheme>
    <SessionProvider>
      <BrandProvider brands={brands} anfang={aktiveBrand}>
      <TourProvider>
        <MobileNavProvider>
        {/* App-Schale fest auf Fensterhöhe: nur <main> scrollt, das Dokument nie (sonst weiße Fläche unter der Sidebar) */}
        <div data-zv-app className="relative flex h-dvh overflow-hidden bg-slate-50">
          <Sidebar />
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <Header />
            <FlaechenMain>
              {/* Breite je Route: Kampagnen-Board breit, alles andere max-w-5xl */}
              <InhaltBreite>
                {creditData && (
                  <div className="mb-6">
                    <CreditWarning
                      balanceCents={creditData.balanceCents}
                      monthlyCredits={creditData.monthlyCredits}
                      plan={creditData.plan}
                    />
                  </div>
                )}
                {children}
              </InhaltBreite>
            </FlaechenMain>
          </div>
        </div>
        </MobileNavProvider>
        <AIPanel />
        <OnboardingChecklist />
        <OnboardingSurveyWatcher />
      </TourProvider>
      </BrandProvider>
    </SessionProvider>
    </AppTheme>
  );
}
