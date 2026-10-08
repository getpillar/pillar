import { Lock, Shield, RefreshCw, KeyRound } from "lucide-react";

export function TrustSection() {
  const securityPillars = [
    {
      icon: Lock,
      title: "Strict Multi-Tenant Isolation",
      description:
        "Every database query and API transaction is strictly scoped by cryptographic tenant context. Your proprietary estimating formulas, subcontractor bid packages, and financials remain entirely isolated.",
      stat: "100% Tenant Boundary Enforced",
    },
    {
      icon: KeyRound,
      title: "Fine-Grained RBAC Governance",
      description:
        "Granular role-based permissions ensure that trade subcontractors, third-party inspectors, and project owners only access data pertinent to their specific contractual scope.",
      stat: "Role-Based Permissions",
    },
    {
      icon: Shield,
      title: "Immutable Compliance Audit Trails",
      description:
        "Every safety check-off, change order approval, and payment application line item is logged with immutable timestamps, author identification, and cryptographic verification for legal defensibility.",
      stat: "Tamper-Evident History",
    },
    {
      icon: RefreshCw,
      title: "Offline-First Mobile Resilience",
      description:
        "Field crews can operate seamlessly in underground basements and remote jobsites without cellular reception. Local data is securely cached and automatically synchronized upon reconnection.",
      stat: "Two-Way Conflict Resolution",
    },
  ];

  return (
    <section
      id="security"
      className="py-24 lg:py-32 bg-[#0a0a0a] border-t border-white/[0.06] relative"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="max-w-3xl mx-auto text-center mb-16 lg:mb-20">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-white/10 bg-white/[0.03] mb-4">
            <span className="w-1.5 h-1.5 rounded-full bg-[#a68b5b]" />
            <span className="text-xs font-medium uppercase tracking-[0.15em] text-[#a68b5b]">
              Enterprise Foundation
            </span>
          </div>
          <h2 className="text-2xl sm:text-4xl font-medium tracking-tight text-white mb-5 leading-tight">
            Security, compliance, and reliability by design.
          </h2>
          <p className="text-base sm:text-lg text-zinc-300 leading-relaxed">
            Commercial real estate and infrastructure projects require absolute
            data integrity. Pillar is architected from the ground up for strict
            enterprise isolation and zero data leakage.
          </p>
        </div>

        {/* 4 Pillars Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8">
          {securityPillars.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div
                key={pillar.title}
                className="p-8 rounded-lg bg-[#121212] border border-white/[0.08] hover:border-white/20 transition-all duration-200"
              >
                <div className="flex items-center justify-between mb-5">
                  <div className="w-11 h-11 rounded bg-[#1a1a1a] border border-white/10 flex items-center justify-center text-[#a68b5b]">
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className="text-xs font-mono text-[#a68b5b] px-2.5 py-1 rounded bg-[#a68b5b]/10 border border-[#a68b5b]/20">
                    {pillar.stat}
                  </span>
                </div>

                <h3 className="text-xl font-semibold text-white tracking-tight mb-3">
                  {pillar.title}
                </h3>
                <p className="text-sm text-zinc-300 leading-relaxed">
                  {pillar.description}
                </p>
              </div>
            );
          })}
        </div>

        {/* Technical Architecture Highlight Box */}
        <div className="mt-12 p-6 md:p-8 rounded-lg bg-[#141414] border border-white/[0.08] flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="space-y-2 text-center md:text-left">
            <h4 className="text-base font-semibold text-white tracking-tight">
              Enterprise Deployment & Security Inquiries
            </h4>
            <p className="text-xs sm:text-sm text-zinc-300 max-w-2xl leading-relaxed">
              Require custom tenant isolation, Single Sign-On (SAML/Okta), or
              enterprise data residency agreements? Our engineering team
              supports enterprise commercial contractors and developers
              worldwide.
            </p>
          </div>
          <a
            href="mailto:enterprise@pillar.build"
            className="px-6 py-3 text-xs font-semibold uppercase tracking-wider text-white bg-white/[0.06] hover:bg-white/[0.1] border border-white/15 rounded-sm transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a68b5b]"
          >
            Contact Security Team
          </a>
        </div>
      </div>
    </section>
  );
}
