"use client";

import { LandingHeader } from "@/components/landing/landing-header";
import { HeroSection } from "@/components/landing/hero-section";
import { ProblemSection } from "@/components/landing/problem-section";
import { DifferentiatorSection } from "@/components/landing/differentiator-section";
import { AgentenSection } from "@/components/landing/agenten-section";
import { IntelligenceSection } from "@/components/landing/intelligence-section";
import { MemorySection } from "@/components/landing/memory-section";
import { WhitelabelSection } from "@/components/landing/whitelabel-section";
import { PlattformSection } from "@/components/landing/plattform/plattform-section";
import { WegeSection } from "@/components/landing/plattform/wege-section";
import { AblaufSection } from "@/components/landing/plattform/ablauf-section";
import { AufteilungSection } from "@/components/landing/plattform/aufteilung-section";
import { FaqSection } from "@/components/landing/faq-section";
import { FinalCTASection } from "@/components/landing/final-cta-section";
import { NewsletterSection } from "@/components/landing/newsletter-section";
import { LandingFooter } from "@/components/landing/landing-footer";
import { LanguageProvider } from "@/components/landing/language-context";
import { CLIENT_PORTAL_ENABLED } from "@/config/features";
export default function LandingPage() {
  return (
    <LanguageProvider>
      <div className="landing-dark flex min-h-screen flex-col">
        <LandingHeader />
        <main>
          <HeroSection />
          <ProblemSection />
          <PlattformSection />
          <WegeSection />
          <AblaufSection />
          <AufteilungSection />
          <DifferentiatorSection />
          <IntelligenceSection />
          <AgentenSection />
          <MemorySection />
          {CLIENT_PORTAL_ENABLED && <WhitelabelSection />}
          <FaqSection />
          <FinalCTASection />
          <NewsletterSection />
        </main>
        <LandingFooter />
      </div>
    </LanguageProvider>
  );
}
