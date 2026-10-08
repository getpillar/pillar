import {
  HardHat,
  Building2,
  UserCheck,
  Wrench,
  CheckCircle2,
} from "lucide-react";

export function RolesSection() {
  const roles = [
    {
      icon: HardHat,
      title: "General Contractors",
      tagline: "Total control over site execution and jobsite profit margins",
      description:
        "Superintendents and project executives orchestrate master schedules, coordinate trade subcontractors, enforce OSHA safety, and manage RFIs without losing hours to manual administration.",
      points: [
        "Master CPM schedule and float tracking",
        "Geofenced daily field reports & headcounts",
        "Automated RFI and submittal review chains",
      ],
    },
    {
      icon: Building2,
      title: "Real Estate Developers & Owners",
      tagline: "Instant capital transparency and milestone accountability",
      description:
        "Replace ambiguous monthly contractor reports with real-time portfolio oversight. Verify progress against milestones before approving bank loan draws or releasing payment applications.",
      points: [
        "Executive portfolio health dashboards",
        "AIA G702 / G703 draw request approvals",
        "Immutable audit logs of all change orders",
      ],
    },
    {
      icon: UserCheck,
      title: "Construction Managers & Owner Reps",
      tagline: "Rigorous quality oversight and contract compliance",
      description:
        "Validate contractor progress claims against real-world field installations. Conduct QA/QC inspections, track punch list resolutions, and verify that materials meet architectural specifications.",
      points: [
        "Independent inspection sign-offs & stamps",
        "Contract specification clash detection",
        "Punch list item assignment and verification",
      ],
    },
    {
      icon: Wrench,
      title: "Trade Subcontractors",
      tagline: "Frictionless field check-ins and accelerated payment cycles",
      description:
        "Equip your crews with a dedicated, zero-confusion portal to log daily workforce numbers, upload insurance certificates (COIs) and lien waivers, and submit clean billing that gets approved faster.",
      points: [
        "Fast mobile crew check-in and task sign-off",
        "Digital COI and lien waiver management",
        "Transparent pay application status tracking",
      ],
    },
  ];

  return (
    <section
      id="workflow"
      className="py-24 lg:py-32 bg-[#0e0e0e] border-t border-white/[0.06] relative"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="max-w-3xl mx-auto text-center mb-16 lg:mb-20">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-white/10 bg-white/[0.03] mb-4">
            <span className="w-1.5 h-1.5 rounded-full bg-[#a68b5b]" />
            <span className="text-xs font-medium uppercase tracking-[0.15em] text-[#a68b5b]">
              Tailored Workspaces
            </span>
          </div>
          <h2 className="text-2xl sm:text-4xl font-medium tracking-tight text-white mb-5 leading-tight">
            Built for every stakeholder across the project lifecycle.
          </h2>
          <p className="text-base sm:text-lg text-zinc-300 leading-relaxed">
            Construction succeeds when all parties work from the same
            synchronized data. Pillar provides dedicated interfaces with strict
            permission boundaries for each role.
          </p>
        </div>

        {/* 4 Roles Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {roles.map((role) => {
            const Icon = role.icon;
            return (
              <div
                key={role.title}
                className="group p-6 rounded-lg bg-[#121212] border border-white/[0.08] hover:border-[#a68b5b]/50 transition-all duration-300 flex flex-col justify-between"
              >
                <div>
                  <div className="w-11 h-11 rounded bg-[#1a1a1a] border border-white/10 group-hover:border-[#a68b5b]/40 flex items-center justify-center text-[#a68b5b] transition-colors mb-5">
                    <Icon className="w-5 h-5" />
                  </div>

                  <h3 className="text-lg font-semibold text-white tracking-tight mb-2 group-hover:text-[#c7ad7c] transition-colors">
                    {role.title}
                  </h3>
                  <p className="text-xs font-medium text-[#a68b5b] mb-4 leading-snug">
                    {role.tagline}
                  </p>
                  <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed mb-6">
                    {role.description}
                  </p>
                </div>

                <div className="pt-4 border-t border-white/[0.06] space-y-2">
                  {role.points.map((pt) => (
                    <div
                      key={pt}
                      className="flex items-start gap-2 text-xs text-zinc-300"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#a68b5b] shrink-0 mt-0.5" />
                      <span>{pt}</span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
