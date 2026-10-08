import {
  Eye,
  ShieldCheck,
  TrendingUp,
  Sparkles,
  ArrowRight,
} from "lucide-react";

export function OutcomesSection() {
  const outcomes = [
    {
      icon: Eye,
      title: "Total Project Visibility",
      subtitle: "Eliminate blind spots between field and trailer",
      description:
        "Connect daily jobsite logs, photo markups, and submittal turnaround times directly to your master schedule. Project executives and owners see verified ground truth in real time.",
      benefit: "Single source of truth across all trades and stakeholders",
      metric: "Real-time synchronization",
    },
    {
      icon: TrendingUp,
      title: "Financial & Retainage Control",
      subtitle: "Protect margins from contract to punch list",
      description:
        "Manage commitment contracts, track pending change orders before they turn into costly claims, and generate standard AIA G702/G703 payment applications with automatic retainage calculations.",
      benefit: "Eliminate billing disputes and unapproved out-of-scope work",
      metric: "AIA G702 / G703 compatible",
    },
    {
      icon: ShieldCheck,
      title: "Compliance on Autopilot",
      subtitle: "Keep every active jobsite audit-ready",
      description:
        "Standardize digital OSHA safety checklists, track subcontractor insurance certificates and lien waivers, and record time-stamped digital signatures for every structural inspection.",
      benefit: "Zero compliance gaps, expired COIs, or missing sign-offs",
      metric: "100% auditable digital records",
    },
    {
      icon: Sparkles,
      title: "Predictive Risk Intelligence",
      subtitle: "Detect critical path delays before they happen",
      description:
        "PillarAI continuously evaluates daily reports, procurement lead times, and weather trends to highlight trade stacking and schedule friction weeks before they impact milestone delivery.",
      benefit: "Proactive schedule mitigation instead of emergency overtime",
      metric: "Early risk alerts & forecasting",
    },
  ];

  return (
    <section
      id="solutions"
      className="py-24 lg:py-32 bg-[#0e0e0e] border-t border-white/[0.06] relative"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="max-w-3xl mx-auto text-center mb-16 lg:mb-20">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-white/10 bg-white/[0.03] mb-4">
            <span className="w-1.5 h-1.5 rounded-full bg-[#a68b5b]" />
            <span className="text-xs font-medium uppercase tracking-[0.15em] text-[#a68b5b]">
              Proven Outcomes
            </span>
          </div>
          <h2 className="text-2xl sm:text-4xl font-medium tracking-tight text-white mb-5 leading-tight">
            Built to eliminate margin erosion and jobsite delays.
          </h2>
          <p className="text-base sm:text-lg text-zinc-300 leading-relaxed">
            Commercial builders lose up to 14% of expected margins to fragmented
            spreadsheets, untracked change orders, and delayed field reporting.
            Pillar delivers clarity at every phase.
          </p>
        </div>

        {/* 4 Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8">
          {outcomes.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="group p-8 rounded-lg bg-[#121212] border border-white/[0.08] hover:border-[#a68b5b]/50 transition-all duration-300 flex flex-col justify-between hover:shadow-xl hover:shadow-black/60"
              >
                <div>
                  {/* Icon & Pill */}
                  <div className="flex items-center justify-between mb-6">
                    <div className="w-12 h-12 rounded bg-[#1a1a1a] border border-white/10 group-hover:border-[#a68b5b]/40 flex items-center justify-center text-[#a68b5b] transition-colors">
                      <Icon className="w-6 h-6" />
                    </div>
                    <span className="text-xs font-mono text-zinc-400 px-2.5 py-1 rounded bg-white/[0.03] border border-white/[0.06]">
                      {item.metric}
                    </span>
                  </div>

                  {/* Title & Subtitle */}
                  <h3 className="text-xl font-semibold text-white tracking-tight mb-2 group-hover:text-[#c7ad7c] transition-colors">
                    {item.title}
                  </h3>
                  <p className="text-xs font-medium uppercase tracking-wider text-[#a68b5b] mb-4">
                    {item.subtitle}
                  </p>

                  {/* Description */}
                  <p className="text-sm text-zinc-300 leading-relaxed mb-6 font-normal">
                    {item.description}
                  </p>
                </div>

                {/* Bottom benefit highlight */}
                <div className="pt-4 border-t border-white/[0.06] flex items-center justify-between text-xs text-zinc-300">
                  <span>{item.benefit}</span>
                  <ArrowRight className="w-4 h-4 text-zinc-400 group-hover:text-[#a68b5b] group-hover:translate-x-1 transition-all shrink-0 ml-2" />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
