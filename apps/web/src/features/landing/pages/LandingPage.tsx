import { useEffect } from "react";
import {
  LandingNav,
  HeroSection,
  OutcomesSection,
  FeatureSpotlights,
  RolesSection,
  TrustSection,
  FinalCTA,
  LandingFooter,
} from "../components";

export function LandingPage() {
  useEffect(() => {
    // Set descriptive enterprise document title
    const prevTitle = document.title;
    document.title =
      "Pillar — The Operating System for Commercial Construction";

    return () => {
      document.title = prevTitle;
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-zinc-100 selection:bg-[#a68b5b] selection:text-black font-sans antialiased">
      {/* Primary Accessible Navigation */}
      <LandingNav />

      {/* Main Content Landmark */}
      <main id="main-content" tabIndex={-1} className="focus:outline-none">
        {/* Hero Section with Value Proposition and High-Fidelity Code-Crafted Cockpit */}
        <HeroSection />

        {/* Core Customer Outcomes (Jobs-to-be-Done) */}
        <OutcomesSection />

        {/* Comprehensive Platform Spotlights with Real Code-Crafted Interactive Previews */}
        <FeatureSpotlights />

        {/* Stakeholder Workspaces (GCs, Developers, CMs, Subcontractors) */}
        <RolesSection />

        {/* Enterprise Foundation: Security, Multi-Tenancy, RBAC, Offline Resilience */}
        <TrustSection />

        {/* Focused Conversion Action */}
        <FinalCTA />
      </main>

      {/* Architectural Enterprise Footer */}
      <LandingFooter />
    </div>
  );
}
