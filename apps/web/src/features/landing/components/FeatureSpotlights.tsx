import { useState } from "react";
import {
  ClipboardCheck,
  DollarSign,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Clock,
  CloudSun,
  ShieldCheck,
  Layers,
} from "lucide-react";

export function FeatureSpotlights() {
  const [aiPrompt, setAiPrompt] = useState(
    "What is the schedule and cost impact if structural steel delivery is delayed by 10 days?",
  );
  const [aiGenerating, setAiGenerating] = useState(false);
  const [checkedItems, setCheckedItems] = useState<Set<string>>(
    () => new Set(["fallProtection", "ppe", "scaffold", "trench"]),
  );

  const toggleCheck = (key: string) => {
    setCheckedItems((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  return (
    <section id="platform" className="py-24 lg:py-32 bg-[#0a0a0a] relative">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="max-w-3xl mx-auto text-center mb-20 lg:mb-28">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-white/10 bg-white/[0.03] mb-4">
            <span className="w-1.5 h-1.5 rounded-full bg-[#a68b5b]" />
            <span className="text-xs font-medium uppercase tracking-[0.15em] text-[#a68b5b]">
              Comprehensive Platform
            </span>
          </div>
          <h2 className="text-2xl sm:text-4xl font-medium tracking-tight text-white mb-5 leading-tight">
            Designed for the jobsite trailer and the executive boardroom.
          </h2>
          <p className="text-base sm:text-lg text-zinc-300 leading-relaxed">
            Every module in Pillar connects directly to the core project ledger.
            No duplicated data entry, no lost paperwork, and no disconnected
            point solutions.
          </p>
        </div>

        <div className="space-y-28 lg:space-y-36">
          {/* Spotlight 1: Field Operations */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Left Content */}
            <div className="lg:col-span-5 space-y-6">
              <div className="inline-flex items-center gap-2 text-xs font-mono font-medium text-[#a68b5b] uppercase tracking-wider">
                <ClipboardCheck className="w-4 h-4" />
                <span>Field Operations & Daily Logs</span>
              </div>
              <h3 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight leading-snug">
                Equip superintendents with tools that thrive on the jobsite.
              </h3>
              <p className="text-sm sm:text-base text-zinc-300 leading-relaxed">
                Capture site conditions, weather observations, trade headcounts,
                and safety checklists in seconds. Built for high-contrast
                visibility outdoors and engineered to work completely offline
                with automatic background sync.
              </p>

              <ul className="space-y-3 text-sm text-zinc-300 pt-2 font-normal">
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="w-4 h-4 text-[#a68b5b] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white font-medium">
                      Automated Weather Logging:
                    </strong>{" "}
                    Pulls hourly temperature, wind, and precipitation for
                    historical delay defensibility.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="w-4 h-4 text-[#a68b5b] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white font-medium">
                      Subcontractor Headcount:
                    </strong>{" "}
                    Geofenced check-ins and headcount verification across every
                    active trade.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="w-4 h-4 text-[#a68b5b] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white font-medium">
                      Digital OSHA Audits:
                    </strong>{" "}
                    Standardized daily safety inspections with photo attachments
                    and digital signatures.
                  </span>
                </li>
              </ul>
            </div>

            {/* Right Code-Crafted UI Preview */}
            <div className="lg:col-span-7">
              <div className="rounded-xl border border-white/10 bg-[#121212] shadow-2xl overflow-hidden">
                <div className="bg-[#181818] px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-red-500/70" />
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500/70" />
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/70" />
                    <span className="ml-2 text-xs font-mono text-zinc-400">
                      Field Ops • Daily Log #DL-0248
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                    Offline Sync: Ready
                  </span>
                </div>

                <div className="p-5 sm:p-6 space-y-5">
                  {/* Weather and Site Header */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3 rounded bg-white/[0.02] border border-white/[0.06]">
                      <div className="flex items-center gap-1.5 text-zinc-400 text-[11px] mb-1">
                        <CloudSun className="w-3.5 h-3.5 text-[#a68b5b]" />
                        <span>Temperature</span>
                      </div>
                      <p className="text-sm font-semibold text-white">
                        72°F Sunny
                      </p>
                      <p className="text-[10px] text-zinc-400">
                        Low Wind (4mph)
                      </p>
                    </div>

                    <div className="p-3 rounded bg-white/[0.02] border border-white/[0.06]">
                      <div className="flex items-center gap-1.5 text-zinc-400 text-[11px] mb-1">
                        <Clock className="w-3.5 h-3.5 text-[#a68b5b]" />
                        <span>Shift Status</span>
                      </div>
                      <p className="text-sm font-semibold text-white">
                        Day Shift 1
                      </p>
                      <p className="text-[10px] text-emerald-400">
                        In Progress
                      </p>
                    </div>

                    <div className="p-3 rounded bg-white/[0.02] border border-white/[0.06]">
                      <div className="flex items-center gap-1.5 text-zinc-400 text-[11px] mb-1">
                        <Layers className="w-3.5 h-3.5 text-[#a68b5b]" />
                        <span>Trades Active</span>
                      </div>
                      <p className="text-sm font-semibold text-white">
                        4 Subcontractors
                      </p>
                      <p className="text-[10px] text-zinc-400">62 Craftsmen</p>
                    </div>

                    <div className="p-3 rounded bg-white/[0.02] border border-white/[0.06]">
                      <div className="flex items-center gap-1.5 text-zinc-400 text-[11px] mb-1">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Safety Audit</span>
                      </div>
                      <p className="text-sm font-semibold text-emerald-400">
                        5/5 Verified
                      </p>
                      <p className="text-[10px] text-zinc-400">
                        Zero Incidents
                      </p>
                    </div>
                  </div>

                  {/* Safety Checklist Interactive Preview */}
                  <div className="bg-[#161616] rounded-lg border border-white/[0.06] p-4">
                    <p className="text-xs font-semibold text-white uppercase tracking-wider mb-3">
                      Daily Pre-Shift OSHA Safety Inspection
                    </p>
                    <div className="space-y-2">
                      {[
                        {
                          key: "fallProtection",
                          label:
                            "Fall Protection & 100% Tie-Off Enforced at Core Perimeters",
                        },
                        {
                          key: "ppe",
                          label:
                            "Hard Hats, High-Vis Vests, and Eye Protection Verified for All Crews",
                        },
                        {
                          key: "scaffold",
                          label:
                            "Scaffolding Green-Tagged by Competent Person (Tri-State)",
                        },
                        {
                          key: "trench",
                          label:
                            "Trench Shoring and Egress Ladders Inspected in Zone B",
                        },
                      ].map((chk) => (
                        <button
                          key={chk.key}
                          type="button"
                          onClick={() => toggleCheck(chk.key)}
                          className="w-full flex items-center justify-between p-2 rounded bg-black/40 hover:bg-black/60 border border-white/[0.04] text-left transition-colors"
                        >
                          <span className="text-xs text-zinc-300 font-sans">
                            {chk.label}
                          </span>
                          <span
                            className={`text-[10px] font-mono px-2 py-0.5 rounded ${
                              checkedItems.has(chk.key)
                                ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                                : "bg-zinc-800 text-zinc-400"
                            }`}
                          >
                            {checkedItems.has(chk.key) ? "PASSED" : "PENDING"}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Field Notes Snippet */}
                  <div className="bg-[#161616] rounded-lg border border-white/[0.06] p-4">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-semibold text-white">
                        Daily Superintendent Note
                      </span>
                      <span className="text-[11px] font-mono text-zinc-400">
                        09:45 AM • Field Entry
                      </span>
                    </div>
                    <p className="text-xs text-zinc-300 leading-relaxed font-sans">
                      "Concrete pump truck arrived on time at Gate 3. Slump
                      tests taken from first 3 mixers averaged 4.5 inches with
                      5.2% air entrainment. Inspector signed off on pour log
                      #CL-102. Rebar clearance confirmed at 3 inches."
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Spotlight 2: Financial Controls (Alternating: Visual on Left, Text on Right) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Left Code-Crafted UI Preview */}
            <div className="lg:col-span-7 order-2 lg:order-1">
              <div className="rounded-xl border border-white/10 bg-[#121212] shadow-2xl overflow-hidden">
                <div className="bg-[#181818] px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-red-500/70" />
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500/70" />
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/70" />
                    <span className="ml-2 text-xs font-mono text-zinc-400">
                      Budget & Retainage Ledger • AIA G702 / G703
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-[#a68b5b] bg-[#a68b5b]/10 px-2 py-0.5 rounded border border-[#a68b5b]/20">
                    Application #08
                  </span>
                </div>

                <div className="p-5 sm:p-6 space-y-5">
                  {/* Financial KPI Summary */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-3.5 bg-black/40 rounded border border-white/[0.06]">
                      <p className="text-[11px] text-zinc-400">
                        Committed Contract
                      </p>
                      <p className="text-lg font-bold text-white font-mono">
                        $18,450,000
                      </p>
                      <div className="w-full bg-zinc-800 h-1 rounded mt-2 overflow-hidden">
                        <div className="bg-[#a68b5b] h-full w-[74%]" />
                      </div>
                    </div>

                    <div className="p-3.5 bg-black/40 rounded border border-white/[0.06]">
                      <p className="text-[11px] text-zinc-400">
                        Invoiced to Date
                      </p>
                      <p className="text-lg font-bold text-white font-mono">
                        $12,915,000
                      </p>
                      <div className="w-full bg-zinc-800 h-1 rounded mt-2 overflow-hidden">
                        <div className="bg-emerald-400 h-full w-[70%]" />
                      </div>
                    </div>

                    <div className="p-3.5 bg-black/40 rounded border border-white/[0.06]">
                      <p className="text-[11px] text-zinc-400">
                        Retainage Withheld (10%)
                      </p>
                      <p className="text-lg font-bold text-amber-400 font-mono">
                        $1,291,500
                      </p>
                      <p className="text-[10px] text-zinc-400 mt-1 font-mono">
                        Held in Escrow
                      </p>
                    </div>
                  </div>

                  {/* Change Order Ledger Table */}
                  <div className="bg-[#161616] rounded-lg border border-white/[0.06] overflow-hidden">
                    <div className="bg-[#1d1d1d] px-4 py-2.5 flex justify-between items-center text-xs font-semibold text-white">
                      <span>Potential & Approved Change Orders</span>
                      <span className="text-[11px] font-mono text-zinc-400">
                        Total Approved: +$235,000
                      </span>
                    </div>

                    <div className="divide-y divide-white/[0.04] text-xs">
                      <div className="px-4 py-3 flex items-center justify-between">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs text-[#a68b5b] font-medium">
                              CO-#102
                            </span>
                            <span className="text-white font-medium">
                              Rock Excavation & Subgrade Over-dig
                            </span>
                          </div>
                          <p className="text-[11px] text-zinc-400 mt-0.5">
                            Verified geotech report; signed off by Civil
                            Engineer
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-mono font-semibold text-white">
                            +$85,000
                          </p>
                          <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                            Approved
                          </span>
                        </div>
                      </div>

                      <div className="px-4 py-3 flex items-center justify-between">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs text-[#a68b5b] font-medium">
                              CO-#105
                            </span>
                            <span className="text-white font-medium">
                              Chilled Water Riser Penetration Reroute
                            </span>
                          </div>
                          <p className="text-[11px] text-zinc-400 mt-0.5">
                            Structural beam collision; RFI #089 coordination
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-mono font-semibold text-amber-400">
                            +$112,500
                          </p>
                          <span className="text-[10px] font-mono text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                            Under Review
                          </span>
                        </div>
                      </div>

                      <div className="px-4 py-3 flex items-center justify-between">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs text-[#a68b5b] font-medium">
                              CO-#108
                            </span>
                            <span className="text-white font-medium">
                              Curtain Wall Anchor Plate Upgrade
                            </span>
                          </div>
                          <p className="text-[11px] text-zinc-400 mt-0.5">
                            Architect requested wind-load specification update
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-mono font-semibold text-zinc-300">
                            +$44,000
                          </p>
                          <span className="text-[10px] font-mono text-zinc-400 bg-zinc-800 px-2 py-0.5 rounded">
                            Pending Owner
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Content */}
            <div className="lg:col-span-5 space-y-6 order-1 lg:order-2">
              <div className="inline-flex items-center gap-2 text-xs font-mono font-medium text-[#a68b5b] uppercase tracking-wider">
                <DollarSign className="w-4 h-4" />
                <span>Financial & Retainage Governance</span>
              </div>
              <h3 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight leading-snug">
                Every dollar tracked from contract to final release.
              </h3>
              <p className="text-sm sm:text-base text-zinc-300 leading-relaxed">
                Maintain absolute fiscal integrity across every project phase.
                Connect prime contracts, purchase orders, subcontractor
                commitments, and owner change orders in one immutable ledger
                that prevents billing surprises.
              </p>

              <ul className="space-y-3 text-sm text-zinc-300 pt-2 font-normal">
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="w-4 h-4 text-[#a68b5b] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white font-medium">
                      AIA G702 / G703 Billing:
                    </strong>{" "}
                    Standardized schedule of values and pay applications
                    generated automatically with contractor certifications.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="w-4 h-4 text-[#a68b5b] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white font-medium">
                      Multi-Tier Change Order Approvals:
                    </strong>{" "}
                    Traceable approval routing ensuring no out-of-scope work
                    proceeds without owner sign-off.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="w-4 h-4 text-[#a68b5b] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white font-medium">
                      Automated Retainage Escrow:
                    </strong>{" "}
                    Tracks 5% to 10% retainage withholdings and releases
                    strictly by trade completion milestones.
                  </span>
                </li>
              </ul>
            </div>
          </div>

          {/* Spotlight 3: PillarAI Intelligence */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Left Content */}
            <div className="lg:col-span-5 space-y-6">
              <div className="inline-flex items-center gap-2 text-xs font-mono font-medium text-[#a68b5b] uppercase tracking-wider">
                <Sparkles className="w-4 h-4" />
                <span>PillarAI Jobsite Intelligence</span>
              </div>
              <h3 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight leading-snug">
                Turn months of unstructured logs into proactive risk prevention.
              </h3>
              <p className="text-sm sm:text-base text-zinc-300 leading-relaxed">
                PillarAI continuously evaluates daily reports, submittal
                turnarounds, weather trends, and procurement lead times. Ask
                complex questions in plain English and receive instant, verified
                project analytics.
              </p>

              <ul className="space-y-3 text-sm text-zinc-300 pt-2 font-normal">
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="w-4 h-4 text-[#a68b5b] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white font-medium">
                      Critical Path Delay Forecasting:
                    </strong>{" "}
                    Identifies downstream trade bottlenecks before they cause
                    liquidated damages.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="w-4 h-4 text-[#a68b5b] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white font-medium">
                      Automated RFI Draft Generation:
                    </strong>{" "}
                    Extracts drawing discrepancies and drafts clear,
                    code-referenced RFIs in seconds.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="w-4 h-4 text-[#a68b5b] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white font-medium">
                      Contract Specification Cross-Checks:
                    </strong>{" "}
                    Verifies subcontractor submittals against architectural
                    specs automatically.
                  </span>
                </li>
              </ul>
            </div>

            {/* Right Code-Crafted UI Preview */}
            <div className="lg:col-span-7">
              <div className="rounded-xl border border-white/10 bg-[#121212] shadow-2xl overflow-hidden">
                <div className="bg-[#181818] px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-red-500/70" />
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500/70" />
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/70" />
                    <span className="ml-2 text-xs font-mono text-zinc-400">
                      PillarAI Assistant • Project Model: Skyline Tower
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-[#a68b5b] flex items-center gap-1">
                    <Sparkles className="w-3 h-3" />
                    Mastra Engine
                  </span>
                </div>

                <div className="p-5 sm:p-6 space-y-4">
                  {/* Natural Language Query Input */}
                  <div className="relative">
                    <div className="flex items-center gap-2 p-3 rounded-lg bg-black/60 border border-[#a68b5b]/30">
                      <Sparkles className="w-4 h-4 text-[#a68b5b] shrink-0" />
                      <input
                        type="text"
                        value={aiPrompt}
                        onChange={(e) => setAiPrompt(e.target.value)}
                        className="bg-transparent text-xs sm:text-sm text-white w-full focus:outline-none placeholder-zinc-500"
                        placeholder="Ask PillarAI anything about this project..."
                        aria-label="Ask PillarAI question"
                      />
                      <button
                        type="button"
                        disabled={aiGenerating}
                        onClick={() => {
                          setAiGenerating(true);
                          setTimeout(() => setAiGenerating(false), 500);
                        }}
                        className="px-2.5 py-1 text-xs font-medium bg-[#a68b5b] text-black rounded hover:bg-[#bfa473] transition-colors shrink-0 disabled:opacity-50"
                      >
                        {aiGenerating ? "Analyzing..." : "Analyze"}
                      </button>
                    </div>
                  </div>

                  {/* AI Structured Response Card */}
                  <div className="rounded-lg bg-[#161616] border border-white/[0.08] p-5 space-y-4">
                    <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                      <div className="flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 text-amber-400" />
                        <span className="text-xs font-semibold text-white uppercase tracking-wider font-mono">
                          Schedule & Cost Impact Analysis
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-zinc-400">
                        Confidence: 94%
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="p-3 rounded bg-black/40 border border-white/[0.04]">
                        <span className="text-zinc-400 text-[11px]">
                          Critical Path Slippage
                        </span>
                        <p className="text-base font-bold text-amber-400 font-mono mt-0.5">
                          +7 Days to Milestone L4
                        </p>
                        <p className="text-[11px] text-zinc-400 mt-1">
                          Downstream dependency: Structural Slab Pour
                        </p>
                      </div>

                      <div className="p-3 rounded bg-black/40 border border-white/[0.04]">
                        <span className="text-zinc-400 text-[11px]">
                          Direct Cost Exposure
                        </span>
                        <p className="text-base font-bold text-white font-mono mt-0.5">
                          ~$28,400 Projected
                        </p>
                        <p className="text-[11px] text-zinc-400 mt-1">
                          Crane standby fee + trade re-sequencing
                        </p>
                      </div>
                    </div>

                    <div>
                      <p className="text-xs font-semibold text-zinc-200 mb-2">
                        Recommended Mitigation Strategy:
                      </p>
                      <div className="space-y-1.5 text-xs text-zinc-300">
                        <div className="flex items-start gap-2">
                          <span className="text-[#a68b5b] font-mono font-bold">
                            1.
                          </span>
                          <span>
                            Advance interior MEP rough-in on Levels 1–2 by 6
                            days to absorb trade downtime.
                          </span>
                        </div>
                        <div className="flex items-start gap-2">
                          <span className="text-[#a68b5b] font-mono font-bold">
                            2.
                          </span>
                          <span>
                            Request fabricator expedite tier-2 delivery with
                            staggered weekend mobilization.
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-white/[0.06] flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="px-3 py-1.5 text-xs font-medium text-white bg-white/[0.06] hover:bg-white/[0.1] rounded border border-white/10 transition-colors"
                      >
                        Adjust Master Schedule
                      </button>
                      <button
                        type="button"
                        className="px-3 py-1.5 text-xs font-medium text-white bg-white/[0.06] hover:bg-white/[0.1] rounded border border-white/10 transition-colors"
                      >
                        Draft Subcontractor Notice
                      </button>
                      <button
                        type="button"
                        className="px-3 py-1.5 text-xs font-medium text-[#0a0a0a] bg-[#a68b5b] hover:bg-[#bfa473] rounded transition-colors"
                      >
                        Create Mitigation Plan
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
