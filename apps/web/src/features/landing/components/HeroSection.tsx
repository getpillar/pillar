import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Shield,
  WifiOff,
  FileCheck2,
  CheckCircle2,
  Clock,
  Users,
  DollarSign,
  Building,
  Calendar,
  CloudSun,
  HardHat,
  ChevronRight,
} from "lucide-react";

export function HeroSection() {
  const [activeTab, setActiveTab] = useState<
    "overview" | "schedule" | "field" | "finance"
  >("overview");

  return (
    <section className="relative pt-32 pb-20 md:pt-40 md:pb-28 overflow-hidden bg-[#0a0a0a]">
      {/* Subtle atmospheric background glow */}
      <div
        className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] md:w-[900px] h-[350px] bg-[#a68b5b]/[0.06] rounded-full blur-[140px] pointer-events-none"
        aria-hidden="true"
      />
      <div
        className="absolute top-10 left-1/4 w-[300px] h-[300px] bg-blue-500/[0.02] rounded-full blur-[120px] pointer-events-none"
        aria-hidden="true"
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        {/* Main Headline Content */}
        <div className="max-w-4xl mx-auto text-center mb-12 md:mb-16">
          {/* Eyebrow Pill */}
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-[#a68b5b]/30 bg-[#a68b5b]/[0.08] mb-6">
            <span className="w-1.5 h-1.5 rounded-full bg-[#a68b5b] animate-pulse" />
            <span className="text-xs font-medium uppercase tracking-[0.15em] text-[#a68b5b]">
              Unified Construction Operating System
            </span>
          </div>

          {/* Single Semantic H1 */}
          <h1 className="text-3xl sm:text-5xl lg:text-6xl font-medium tracking-tight text-white leading-[1.12] mb-6">
            The operating system for teams that build{" "}
            <span className="text-[#a68b5b] italic font-serif">on time</span>{" "}
            and{" "}
            <span className="text-[#a68b5b] italic font-serif">on budget</span>.
          </h1>

          {/* Clear Subheadline */}
          <p className="text-base sm:text-lg lg:text-xl text-zinc-300 font-normal leading-relaxed max-w-3xl mx-auto mb-8">
            Pillar unifies daily jobsite logs, project accounting, submittals,
            and compliance into a single real-time source of truth. Built
            specifically for general contractors, real estate developers, and
            construction managers.
          </p>

          {/* Action CTAs */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mb-10">
            <Link
              to="/register"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 text-sm font-semibold uppercase tracking-wider text-[#0a0a0a] bg-[#a68b5b] hover:bg-[#bfa473] active:bg-[#92784b] transition-all duration-200 rounded-sm shadow-lg shadow-[#a68b5b]/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <span>Start Free 14-Day Trial</span>
              <ArrowRight className="w-4 h-4" />
            </Link>

            <a
              href="#platform"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 text-sm font-medium tracking-wide text-zinc-200 hover:text-white bg-[#141414] hover:bg-[#1a1a1a] border border-white/10 hover:border-white/20 transition-all duration-200 rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a68b5b]"
            >
              <span>Explore Platform Capabilities</span>
              <ChevronRight className="w-4 h-4 text-zinc-400" />
            </a>
          </div>

          {/* Reassurance Trust Signals */}
          <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-3 text-xs text-zinc-400 pt-2 border-t border-white/[0.06]">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#a68b5b]" />
              <span>Multi-Tenant Row-Level Isolation</span>
            </div>
            <div className="flex items-center gap-2">
              <WifiOff className="w-4 h-4 text-[#a68b5b]" />
              <span>Offline-First Mobile Field Ops</span>
            </div>
            <div className="flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-[#a68b5b]" />
              <span>AIA G702 / G703 Progress Billing</span>
            </div>
          </div>
        </div>

        {/* Code-Crafted High-Fidelity Product Visualization */}
        <div className="relative max-w-6xl mx-auto">
          {/* Subtle outer glow border */}
          <div className="rounded-xl border border-white/15 bg-[#111111] shadow-2xl shadow-black/80 overflow-hidden">
            {/* Window Topbar */}
            <div className="flex items-center justify-between px-4 py-3 bg-[#161616] border-b border-white/[0.08]">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-red-500/80 inline-block" />
                <span className="w-3 h-3 rounded-full bg-amber-500/80 inline-block" />
                <span className="w-3 h-3 rounded-full bg-emerald-500/80 inline-block" />
                <span className="ml-3 text-xs font-mono text-zinc-400 hidden sm:inline-block">
                  app.pillar.build/projects/metropolitan-tower/control-plane
                </span>
              </div>
              <div className="flex items-center gap-3 text-xs text-zinc-400">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 font-mono text-[11px] border border-emerald-500/20">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Live Sync
                </span>
                <span className="hidden md:inline font-mono text-zinc-400 text-xs">
                  Tenant: Skystone Commercial GC
                </span>
              </div>
            </div>

            {/* Application Top Bar inside Preview */}
            <div className="px-5 py-4 bg-[#141414] border-b border-white/[0.06] flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded bg-[#a68b5b]/10 border border-[#a68b5b]/30 flex items-center justify-center text-[#a68b5b]">
                  <Building className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-semibold text-white tracking-tight">
                      Metropolitan Tower — Phase 2 Substructure
                    </h2>
                    <span className="px-2 py-0.5 text-[10px] uppercase font-bold tracking-wider rounded bg-[#a68b5b]/15 text-[#a68b5b] border border-[#a68b5b]/30">
                      Active Jobsite
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400 font-mono">
                    Contract #CON-2026-881 • 450 Lexington Ave, New York, NY
                  </p>
                </div>
              </div>

              {/* Interactive Workspace Navigation Tabs */}
              <div className="flex items-center bg-[#0d0d0d] p-1 rounded border border-white/10 self-start md:self-auto overflow-x-auto max-w-full">
                <button
                  type="button"
                  onClick={() => setActiveTab("overview")}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    activeTab === "overview"
                      ? "bg-[#222222] text-white shadow-sm"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  Project Overview
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("schedule")}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    activeTab === "schedule"
                      ? "bg-[#222222] text-white shadow-sm"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  Milestones & Schedule
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("field")}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    activeTab === "field"
                      ? "bg-[#222222] text-white shadow-sm"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  Field Daily Logs
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("finance")}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    activeTab === "finance"
                      ? "bg-[#222222] text-white shadow-sm"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  Budget & Change Orders
                </button>
              </div>
            </div>

            {/* 4 Core KPI Stat Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-white/[0.06] border-b border-white/[0.06]">
              <div className="bg-[#121212] p-4">
                <div className="flex items-center justify-between text-zinc-400 text-xs mb-1">
                  <span>Approved Budget</span>
                  <DollarSign className="w-3.5 h-3.5 text-[#a68b5b]" />
                </div>
                <div className="text-lg lg:text-xl font-semibold text-white font-mono">
                  $42,850,000
                </div>
                <div className="text-[11px] text-zinc-400 mt-1 flex items-center justify-between">
                  <span>Committed: 73.8%</span>
                  <span className="text-[#a68b5b]">On Target</span>
                </div>
              </div>

              <div className="bg-[#121212] p-4">
                <div className="flex items-center justify-between text-zinc-400 text-xs mb-1">
                  <span>Schedule Velocity</span>
                  <Clock className="w-3.5 h-3.5 text-emerald-400" />
                </div>
                <div className="text-lg lg:text-xl font-semibold text-emerald-400 font-mono">
                  +3 Days Ahead
                </div>
                <div className="text-[11px] text-zinc-400 mt-1 flex items-center justify-between">
                  <span>Foundation Mat Pour</span>
                  <span className="text-zinc-300">Phase 2</span>
                </div>
              </div>

              <div className="bg-[#121212] p-4">
                <div className="flex items-center justify-between text-zinc-400 text-xs mb-1">
                  <span>Workforce Headcount</span>
                  <Users className="w-3.5 h-3.5 text-[#a68b5b]" />
                </div>
                <div className="text-lg lg:text-xl font-semibold text-white font-mono">
                  74 Trades Active
                </div>
                <div className="text-[11px] text-zinc-400 mt-1 flex items-center justify-between">
                  <span>12 Direct • 62 Trade Subs</span>
                  <span className="text-emerald-400">100% Signed-In</span>
                </div>
              </div>

              <div className="bg-[#121212] p-4">
                <div className="flex items-center justify-between text-zinc-400 text-xs mb-1">
                  <span>Compliance & Safety</span>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                </div>
                <div className="text-lg lg:text-xl font-semibold text-white font-mono">
                  0 Incidents
                </div>
                <div className="text-[11px] text-zinc-400 mt-1 flex items-center justify-between">
                  <span>OSHA Audit Verified</span>
                  <span className="text-zinc-300">Today 07:30</span>
                </div>
              </div>
            </div>

            {/* Dynamic Interactive Body based on Tab */}
            <div className="p-5 md:p-6 bg-[#0f0f0f] min-h-[380px]">
              {activeTab === "overview" && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* Left: Milestone Timeline */}
                  <div className="lg:col-span-7 bg-[#141414] rounded-lg border border-white/[0.08] p-5">
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-[#a68b5b]" />
                        <h3 className="text-sm font-semibold text-white tracking-wide uppercase font-sans">
                          Milestone Critical Path
                        </h3>
                      </div>
                      <span className="text-xs font-mono text-zinc-400">
                        Overall: 64% Complete
                      </span>
                    </div>

                    {/* Progress Bar */}
                    <div className="w-full h-2 bg-zinc-800 rounded-full overflow-hidden mb-5">
                      <div className="h-full bg-gradient-to-r from-[#a68b5b] to-[#c7ad7c] rounded-full w-[64%]" />
                    </div>

                    {/* Milestones list */}
                    <div className="space-y-3 font-sans">
                      <div className="flex items-center justify-between p-2.5 rounded bg-white/[0.02] border border-white/[0.04]">
                        <div className="flex items-center gap-3">
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                          <div>
                            <p className="text-xs font-medium text-white">
                              Excavation & Secant Pile Wall
                            </p>
                            <p className="text-[11px] text-zinc-400">
                              Completed on schedule by Apex Shoring
                            </p>
                          </div>
                        </div>
                        <span className="text-[11px] font-mono text-zinc-400 px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400">
                          100% DONE
                        </span>
                      </div>

                      <div className="flex items-center justify-between p-2.5 rounded bg-white/[0.02] border border-white/[0.04]">
                        <div className="flex items-center gap-3">
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                          <div>
                            <p className="text-xs font-medium text-white">
                              Foundation Mat Slab Pour (4,200 cu. yd.)
                            </p>
                            <p className="text-[11px] text-zinc-400">
                              Core test passed 28-day spec (6,200 PSI)
                            </p>
                          </div>
                        </div>
                        <span className="text-[11px] font-mono text-zinc-400 px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400">
                          100% DONE
                        </span>
                      </div>

                      <div className="flex items-center justify-between p-2.5 rounded bg-[#a68b5b]/[0.06] border border-[#a68b5b]/30">
                        <div className="flex items-center gap-3">
                          <div className="w-4 h-4 rounded-full border-2 border-[#a68b5b] border-t-transparent animate-spin shrink-0" />
                          <div>
                            <p className="text-xs font-semibold text-white">
                              Core Wall Rebar & Jump Form (Level B2 to L1)
                            </p>
                            <p className="text-[11px] text-[#a68b5b]">
                              In progress • Inspection scheduled today 14:00
                            </p>
                          </div>
                        </div>
                        <span className="text-[11px] font-mono font-medium text-[#a68b5b] px-2 py-0.5 rounded bg-[#a68b5b]/20">
                          72% ACTIVE
                        </span>
                      </div>

                      <div className="flex items-center justify-between p-2.5 rounded bg-white/[0.02] border border-white/[0.04] opacity-75">
                        <div className="flex items-center gap-3">
                          <div className="w-4 h-4 rounded-full border border-zinc-600 shrink-0" />
                          <div>
                            <p className="text-xs font-medium text-zinc-300">
                              Structural Steel Erection (Tiers 1-4)
                            </p>
                            <p className="text-[11px] text-zinc-400">
                              Mobilization Nov 15 • Metro Steel Fabricators
                            </p>
                          </div>
                        </div>
                        <span className="text-[11px] font-mono text-zinc-400 px-2 py-0.5 rounded bg-zinc-800">
                          UPCOMING
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Right: Live Field Stream & Telemetry */}
                  <div className="lg:col-span-5 bg-[#141414] rounded-lg border border-white/[0.08] p-5 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between mb-4">
                        <div className="flex items-center gap-2">
                          <HardHat className="w-4 h-4 text-[#a68b5b]" />
                          <h3 className="text-sm font-semibold text-white tracking-wide uppercase font-sans">
                            Jobsite Daily Stream
                          </h3>
                        </div>
                        <span className="text-[11px] font-mono text-[#a68b5b]">
                          Today • Oct 28
                        </span>
                      </div>

                      <div className="space-y-3 font-sans">
                        <div className="border-l-2 border-[#a68b5b] pl-3 py-1">
                          <p className="text-xs font-medium text-white">
                            Slump test verified for Zone B Pour
                          </p>
                          <p className="text-[11px] text-zinc-400">
                            Superintendent Marcus V. • Slump 4.5 in, Air 5.2%
                          </p>
                          <span className="text-[10px] font-mono text-zinc-400">
                            09:30 AM • Signed & Logged
                          </span>
                        </div>

                        <div className="border-l-2 border-emerald-400 pl-3 py-1">
                          <p className="text-xs font-medium text-white">
                            Daily OSHA Toolbox Safety Talk
                          </p>
                          <p className="text-[11px] text-zinc-400">
                            Topic: Trench safety & tie-off procedures (62
                            signatures)
                          </p>
                          <span className="text-[10px] font-mono text-zinc-400">
                            07:45 AM • Field Sign-Off
                          </span>
                        </div>

                        <div className="border-l-2 border-zinc-600 pl-3 py-1">
                          <p className="text-xs font-medium text-white">
                            RFI #089 Response Received
                          </p>
                          <p className="text-[11px] text-zinc-400">
                            SE confirmed rebar spacing adjustment at core
                            opening
                          </p>
                          <span className="text-[10px] font-mono text-zinc-400">
                            Yesterday • Thornton Structural
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-white/[0.08] flex items-center justify-between text-xs text-zinc-400 font-mono">
                      <span>Sync Engine: WebSocket SSL</span>
                      <span className="text-emerald-400">Latency: 28ms</span>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === "schedule" && (
                <div className="bg-[#141414] rounded-lg border border-white/[0.08] p-5">
                  <div className="flex items-center justify-between mb-4 pb-3 border-b border-white/[0.06]">
                    <div>
                      <h3 className="text-sm font-semibold text-white">
                        Master CPM Gantt & Trade Sequence
                      </h3>
                      <p className="text-xs text-zinc-400">
                        Critical Path Method (CPM) with automatic float
                        calculations
                      </p>
                    </div>
                    <span className="text-xs font-mono text-[#a68b5b] bg-[#a68b5b]/10 px-2.5 py-1 rounded border border-[#a68b5b]/20">
                      Float Variance: +3 Days
                    </span>
                  </div>

                  <div className="space-y-3 font-mono text-xs">
                    <div className="grid grid-cols-12 gap-2 items-center text-zinc-400 font-medium pb-2 border-b border-white/[0.04]">
                      <div className="col-span-4">WBS TASK NAME</div>
                      <div className="col-span-2">TRADE SUBCONTRACTOR</div>
                      <div className="col-span-2">DURATION</div>
                      <div className="col-span-4">
                        SCHEDULE TIMELINE (Q3-Q4)
                      </div>
                    </div>

                    <div className="grid grid-cols-12 gap-2 items-center py-2 border-b border-white/[0.04]">
                      <div className="col-span-4 text-white font-sans flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>1.1 Bulk Excavation & Bench</span>
                      </div>
                      <div className="col-span-2 text-zinc-300">
                        Apex Earthworks
                      </div>
                      <div className="col-span-2 text-zinc-400">32 Days</div>
                      <div className="col-span-4">
                        <div className="h-4 bg-emerald-500/30 rounded border border-emerald-500/50 w-full flex items-center px-2 text-[10px] text-emerald-300">
                          Complete
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-12 gap-2 items-center py-2 border-b border-white/[0.04]">
                      <div className="col-span-4 text-white font-sans flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>1.2 Foundation Raft Rebar Cage</span>
                      </div>
                      <div className="col-span-2 text-zinc-300">
                        City Rebar Co.
                      </div>
                      <div className="col-span-2 text-zinc-400">18 Days</div>
                      <div className="col-span-4">
                        <div className="h-4 bg-emerald-500/30 rounded border border-emerald-500/50 w-full flex items-center px-2 text-[10px] text-emerald-300">
                          Complete
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-12 gap-2 items-center py-2 border-b border-white/[0.04] bg-[#a68b5b]/[0.05]">
                      <div className="col-span-4 text-white font-sans font-semibold flex items-center gap-2">
                        <div className="w-3.5 h-3.5 rounded-full border-2 border-[#a68b5b] border-t-transparent animate-spin shrink-0" />
                        <span>1.3 Core Shear Wall Hydraulic Lift</span>
                      </div>
                      <div className="col-span-2 text-[#a68b5b]">
                        Tri-State Formwork
                      </div>
                      <div className="col-span-2 text-white">45 Days</div>
                      <div className="col-span-4">
                        <div className="h-4 bg-[#a68b5b]/40 rounded border border-[#a68b5b] w-[72%] flex items-center px-2 text-[10px] text-white">
                          Day 32 of 45 (72%)
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-12 gap-2 items-center py-2">
                      <div className="col-span-4 text-zinc-300 font-sans flex items-center gap-2">
                        <div className="w-3.5 h-3.5 rounded-full border border-zinc-600 shrink-0" />
                        <span>1.4 Structural Steel Columns L1-L4</span>
                      </div>
                      <div className="col-span-2 text-zinc-400">
                        Metro Steel Works
                      </div>
                      <div className="col-span-2 text-zinc-400">28 Days</div>
                      <div className="col-span-4">
                        <div className="h-4 bg-zinc-800 rounded border border-zinc-700 w-1/2 ml-[40%] flex items-center px-2 text-[10px] text-zinc-400">
                          Starts Nov 15
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === "field" && (
                <div className="bg-[#141414] rounded-lg border border-white/[0.08] p-5">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                    <div className="p-3.5 rounded bg-white/[0.02] border border-white/[0.06] flex items-center gap-3">
                      <CloudSun className="w-8 h-8 text-[#a68b5b]" />
                      <div>
                        <p className="text-xs text-zinc-400">
                          Site Weather Telemetry
                        </p>
                        <p className="text-sm font-semibold text-white">
                          72°F • Sunny • Low Wind
                        </p>
                        <p className="text-[11px] text-emerald-400 font-mono">
                          Ideal for Concrete Curing
                        </p>
                      </div>
                    </div>

                    <div className="p-3.5 rounded bg-white/[0.02] border border-white/[0.06] flex items-center gap-3">
                      <Users className="w-8 h-8 text-[#a68b5b]" />
                      <div>
                        <p className="text-xs text-zinc-400">
                          Verified Trades On-Site
                        </p>
                        <p className="text-sm font-semibold text-white">
                          74 Craftsmen (5 Trades)
                        </p>
                        <p className="text-[11px] text-zinc-400 font-mono">
                          Geofence Check-in 100%
                        </p>
                      </div>
                    </div>

                    <div className="p-3.5 rounded bg-white/[0.02] border border-white/[0.06] flex items-center gap-3">
                      <FileCheck2 className="w-8 h-8 text-emerald-400" />
                      <div>
                        <p className="text-xs text-zinc-400">
                          Daily Safety Compliance
                        </p>
                        <p className="text-sm font-semibold text-white">
                          18/18 Points Verified
                        </p>
                        <p className="text-[11px] text-emerald-400 font-mono">
                          Signed by PM at 07:30
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="rounded border border-white/[0.06] overflow-hidden">
                    <div className="bg-[#181818] px-4 py-2 text-xs font-semibold text-white uppercase tracking-wider flex justify-between">
                      <span>Today's Subcontractor Headcount & Scopes</span>
                      <span className="font-mono text-[#a68b5b]">
                        Daily Shift 07:00 - 15:30
                      </span>
                    </div>
                    <div className="divide-y divide-white/[0.04] text-xs">
                      <div className="px-4 py-2.5 flex items-center justify-between">
                        <div>
                          <span className="font-semibold text-white">
                            Tri-State Formwork LLC
                          </span>
                          <span className="text-zinc-400 ml-2">
                            (28 Carpenters & Laborers)
                          </span>
                          <p className="text-[11px] text-zinc-400">
                            Erecting jump form shuttering on Core Wall B East
                          </p>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 font-mono text-[11px]">
                          Active • Zone B
                        </span>
                      </div>
                      <div className="px-4 py-2.5 flex items-center justify-between">
                        <div>
                          <span className="font-semibold text-white">
                            City Rebar & Ironworkers
                          </span>
                          <span className="text-zinc-400 ml-2">
                            (22 Ironworkers)
                          </span>
                          <p className="text-[11px] text-zinc-400">
                            Tying #11 vertical rebar bundles for sheer columns
                          </p>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 font-mono text-[11px]">
                          Active • Zone A
                        </span>
                      </div>
                      <div className="px-4 py-2.5 flex items-center justify-between">
                        <div>
                          <span className="font-semibold text-white">
                            Apex MEP Electrical
                          </span>
                          <span className="text-zinc-400 ml-2">
                            (12 Electricians)
                          </span>
                          <p className="text-[11px] text-zinc-400">
                            Installing ground loop conduit into foundation
                            embeds
                          </p>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 font-mono text-[11px]">
                          Active • Zone C
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === "finance" && (
                <div className="bg-[#141414] rounded-lg border border-white/[0.08] p-5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-5">
                    <div className="p-3.5 bg-black/40 rounded border border-white/[0.06]">
                      <p className="text-xs text-zinc-400">
                        Original Prime Contract
                      </p>
                      <p className="text-lg font-bold text-white font-mono">
                        $41,500,000
                      </p>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        Lump Sum GMP
                      </p>
                    </div>
                    <div className="p-3.5 bg-black/40 rounded border border-white/[0.06]">
                      <p className="text-xs text-zinc-400">
                        Approved Owner Changes
                      </p>
                      <p className="text-lg font-bold text-[#a68b5b] font-mono">
                        +$1,350,000
                      </p>
                      <p className="text-[11px] text-emerald-400 mt-0.5">
                        3 Approved / 1 Pending
                      </p>
                    </div>
                    <div className="p-3.5 bg-black/40 rounded border border-white/[0.06]">
                      <p className="text-xs text-zinc-400">
                        Adjusted Total Budget
                      </p>
                      <p className="text-lg font-bold text-white font-mono">
                        $42,850,000
                      </p>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        10% Retainage Withheld
                      </p>
                    </div>
                  </div>

                  <div className="rounded border border-white/[0.06] overflow-hidden">
                    <div className="bg-[#181818] px-4 py-2 text-xs font-semibold text-white flex justify-between items-center">
                      <span>Potential Change Order (PCO) Ledger</span>
                      <span className="font-mono text-zinc-400 text-[11px]">
                        AIA G702 / G703 Synced
                      </span>
                    </div>
                    <div className="divide-y divide-white/[0.04] text-xs">
                      <div className="px-4 py-3 flex items-center justify-between">
                        <div>
                          <span className="font-mono text-xs text-[#a68b5b]">
                            PCO #102
                          </span>
                          <span className="text-white font-medium ml-2">
                            Foundation Dewatering & Subgrade Stabilization
                          </span>
                          <p className="text-[11px] text-zinc-400">
                            Caused by unmapped underground utility duct
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-mono font-semibold text-white">
                            +$85,000
                          </p>
                          <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 font-mono text-[10px]">
                            APPROVED BY OWNER
                          </span>
                        </div>
                      </div>

                      <div className="px-4 py-3 flex items-center justify-between">
                        <div>
                          <span className="font-mono text-xs text-[#a68b5b]">
                            PCO #105
                          </span>
                          <span className="text-white font-medium ml-2">
                            Core Penetration Re-engineering (MEP Clash)
                          </span>
                          <p className="text-[11px] text-zinc-400">
                            Rerouting 14-inch chilled water riser through shear
                            wall
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-mono font-semibold text-amber-400">
                            +$112,500
                          </p>
                          <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 font-mono text-[10px]">
                            UNDER ARCHITECT REVIEW
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
