import { useParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Clock,
  AlertTriangle,
  CheckCircle2,
  Bell,
  Users,
  FileText,
  Search,
  Building2,
  RefreshCw,
  TrendingUp,
  Sparkles,
  ShieldAlert,
  ArrowUpRight,
  UserCheck,
  Zap,
} from "lucide-react";
import { projectsApi } from "@/lib/api";
import { projectKeys } from "@/lib/query-keys";
import { useDocumentBottlenecks } from "@/features/documents/hooks/useDocumentBottlenecks";

const ROLE_OPTIONS = [
  { value: "ALL", label: "All Roles" },
  { value: "architect", label: "Architect" },
  { value: "engineer", label: "Engineer" },
  { value: "owner", label: "Owner" },
  { value: "pm", label: "Project Manager" },
  { value: "consultant", label: "Consultant" },
];

interface ProjectOption {
  id: string;
  name: string;
}

export function DocumentBottlenecksPage() {
  const { projectId: routeProjectId } = useParams<{ projectId?: string }>();

  const { data: projectsData } = useQuery({
    queryKey: projectKeys.all,
    queryFn: () => projectsApi.list().then((res) => res.data),
  });
  const projects: ProjectOption[] = (projectsData || []) as ProjectOption[];

  const {
    projectId,
    setProjectId,
    searchQuery,
    setSearchQuery,
    roleFilter,
    setRoleFilter,
    remindStatus,
    setRemindStatus,
    summary,
    totalPending,
    totalResolved,
    resolutionRate,
    isTurnaroundWithinSla,
    agingBreakdown,
    criticalAndDelayedCount,
    filteredReviewers,
    reviewersWithDelaysCount,
    isLoading,
    isError,
    refetch,
    sendReminders,
    isReminding,
  } = useDocumentBottlenecks(routeProjectId);

  const activeProject = projects.find(
    (p) => p.id === (projectId || routeProjectId),
  );

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-12">
      {/* Top Breadcrumb / Context Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-mono tracking-[0.2em] text-[#A68B5B] uppercase mb-1">
            Quality & Operations Intelligence
          </p>
          <h1 className="text-2xl font-medium text-white tracking-tight">
            Document Approval Bottlenecks
          </h1>
          <p className="text-xs text-[#718096] mt-0.5">
            Monitor review cycle times, enforce 5-day SLAs, and resolve reviewer
            backlogs across engineering and architecture.
          </p>
        </div>

        {/* Global Controls: Project Selector & Automated Reminder CTA */}
        <div className="flex items-center gap-3">
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] px-3 py-2 flex items-center gap-2">
            <Building2 className="h-4 w-4 text-[#4A5568]" />
            <select
              aria-label="Filter approvals by project"
              value={projectId || ""}
              onChange={(e) => setProjectId(e.target.value || undefined)}
              className="bg-transparent text-white text-xs focus:outline-none min-w-[180px]"
            >
              <option value="" className="bg-[#0A0A0A] text-white">
                Portfolio Overview (All Projects)
              </option>
              {projects.map((p) => (
                <option
                  key={p.id}
                  value={p.id}
                  className="bg-[#0A0A0A] text-white"
                >
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={() => refetch()}
            title="Refresh Metrics"
            className="p-2.5 bg-[#0A0A0A] border border-[#1A1A1A] text-[#A0AEC0] hover:text-white hover:border-[#2D3748] transition-colors"
          >
            <RefreshCw
              className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`}
            />
          </button>

          <button
            onClick={sendReminders}
            disabled={isReminding}
            className="flex items-center gap-2 px-4 py-2.5 bg-[#A68B5B] text-[#0A0A0A] text-xs font-medium tracking-[0.05em] uppercase hover:bg-[#8A7048] transition-colors shadow-lg shadow-[#A68B5B]/10 disabled:opacity-50"
          >
            <Bell
              className={`h-4 w-4 ${isReminding ? "animate-bounce" : ""}`}
            />
            {isReminding ? "Sending Reminders..." : "Send Stalled Reminders"}
          </button>
        </div>
      </div>

      {/* Sub-Navigation Tabs */}
      <div className="flex items-center gap-1 border-b border-[#1A1A1A] pb-px overflow-x-auto">
        <Link
          to={
            activeProject
              ? `/projects/${activeProject.id}/documents`
              : "/documents"
          }
          className="px-4 py-2 text-xs font-medium text-[#718096] hover:text-[#E1E1E1] border-b-2 border-transparent transition-colors whitespace-nowrap"
        >
          Document Explorer
        </Link>
        <Link
          to={
            activeProject
              ? `/projects/${activeProject.id}/document-versions`
              : "/documents"
          }
          className="px-4 py-2 text-xs font-medium text-[#718096] hover:text-[#E1E1E1] border-b-2 border-transparent transition-colors whitespace-nowrap"
        >
          Version Control & Approvals
        </Link>
        <span className="px-4 py-2 text-xs font-medium text-[#A68B5B] border-b-2 border-[#A68B5B] whitespace-nowrap flex items-center gap-1.5">
          <Zap className="h-3.5 w-3.5" />
          Approval Bottlenecks
        </span>
        {activeProject && (
          <>
            <Link
              to={`/projects/${activeProject.id}/revision-overlay`}
              className="px-4 py-2 text-xs font-medium text-[#718096] hover:text-[#E1E1E1] border-b-2 border-transparent transition-colors whitespace-nowrap"
            >
              Revision Overlay
            </Link>
            <Link
              to={`/projects/${activeProject.id}/photos`}
              className="px-4 py-2 text-xs font-medium text-[#718096] hover:text-[#E1E1E1] border-b-2 border-transparent transition-colors whitespace-nowrap"
            >
              Photo Gallery
            </Link>
          </>
        )}
      </div>

      {/* Reminder Status Alert Banner */}
      {remindStatus && (
        <div
          className={`p-4 border flex items-center justify-between gap-3 text-xs transition-all ${
            remindStatus.success
              ? "bg-[#4A9079]/10 border-[#4A9079]/30 text-[#4A9079]"
              : "bg-[#9E534F]/10 border-[#9E534F]/30 text-[#9E534F]"
          }`}
        >
          <div className="flex items-center gap-2">
            {remindStatus.success ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            )}
            <span>{remindStatus.message}</span>
          </div>
          <button
            onClick={() => setRemindStatus(null)}
            className="text-xs font-mono uppercase hover:underline opacity-80"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {isLoading ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-28 bg-[#0A0A0A] border border-[#1A1A1A] animate-pulse p-4"
              />
            ))}
          </div>
          <div className="h-64 bg-[#0A0A0A] border border-[#1A1A1A] animate-pulse p-6" />
        </div>
      ) : isError ? (
        <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-8 text-center">
          <AlertTriangle className="h-8 w-8 text-[#9E534F] mx-auto mb-3" />
          <h3 className="text-sm font-medium text-white mb-1">
            Failed to load bottleneck analytics
          </h3>
          <p className="text-xs text-[#718096] mb-4">
            An error occurred while fetching document turnaround data.
          </p>
          <button
            onClick={() => refetch()}
            className="px-4 py-2 bg-[#1A1A1A] text-white text-xs font-mono hover:bg-[#2D3748] transition-colors"
          >
            Try Again
          </button>
        </div>
      ) : (
        <>
          {/* Section 1: KPI Scorecards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Total Pending */}
            <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-5 relative overflow-hidden">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[11px] font-mono tracking-wider text-[#718096] uppercase">
                  Pending Approvals
                </span>
                <Clock className="h-4 w-4 text-[#A68B5B]" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-medium text-white font-mono">
                  {totalPending}
                </span>
                <span className="text-xs text-[#718096]">workflows active</span>
              </div>
              <div className="mt-3 flex items-center gap-1.5 text-[11px]">
                {criticalAndDelayedCount > 0 ? (
                  <span className="text-[#C4786B] font-mono flex items-center gap-1">
                    <ShieldAlert className="h-3 w-3" />
                    {criticalAndDelayedCount} overdue ({">"} 7d)
                  </span>
                ) : (
                  <span className="text-[#4A9079] font-mono flex items-center gap-1">
                    <CheckCircle2 className="h-3 w-3" />
                    All reviews on-track
                  </span>
                )}
              </div>
            </div>

            {/* Average Turnaround Time */}
            <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-5 relative overflow-hidden">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[11px] font-mono tracking-wider text-[#718096] uppercase">
                  Avg Turnaround
                </span>
                <TrendingUp
                  className={`h-4 w-4 ${isTurnaroundWithinSla ? "text-[#4A9079]" : "text-[#C4786B]"}`}
                />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-medium text-white font-mono">
                  {summary.avgTurnaroundDays}
                </span>
                <span className="text-xs text-[#718096]">days / review</span>
              </div>
              <div className="mt-3 flex items-center gap-1.5 text-[11px]">
                <span className="font-mono text-[#718096]">SLA Target:</span>
                <span className="font-mono text-white">
                  {summary.targetTurnaroundDays} days
                </span>
                <span
                  className={`ml-auto px-1.5 py-0.5 text-[10px] font-mono uppercase ${
                    isTurnaroundWithinSla
                      ? "bg-[#4A9079]/10 text-[#4A9079] border border-[#4A9079]/20"
                      : "bg-[#C4786B]/10 text-[#C4786B] border border-[#C4786B]/20"
                  }`}
                >
                  {isTurnaroundWithinSla ? "Within SLA" : "Exceeding SLA"}
                </span>
              </div>
            </div>

            {/* Reviewers with Delays */}
            <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-5 relative overflow-hidden">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[11px] font-mono tracking-wider text-[#718096] uppercase">
                  Reviewer Bottlenecks
                </span>
                <Users className="h-4 w-4 text-[#6B8EC4]" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-medium text-white font-mono">
                  {reviewersWithDelaysCount}
                </span>
                <span className="text-xs text-[#718096]">
                  of {summary.reviewerBottlenecks.length} reviewers
                </span>
              </div>
              <div className="mt-3 flex items-center gap-1.5 text-[11px]">
                <span className="text-[#718096] font-mono">
                  {reviewersWithDelaysCount > 0
                    ? "Backlog attention recommended"
                    : "No individual bottlenecks detected"}
                </span>
              </div>
            </div>

            {/* Resolved Approvals */}
            <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-5 relative overflow-hidden">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[11px] font-mono tracking-wider text-[#718096] uppercase">
                  Resolved History
                </span>
                <UserCheck className="h-4 w-4 text-[#4A9079]" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-medium text-white font-mono">
                  {totalResolved}
                </span>
                <span className="text-xs text-[#718096]">
                  approved / rejected
                </span>
              </div>
              <div className="mt-3 flex items-center justify-between text-[11px]">
                <span className="text-[#718096] font-mono">
                  Resolution Velocity
                </span>
                <span className="text-[#4A9079] font-mono font-medium">
                  {resolutionRate}% closed
                </span>
              </div>
            </div>
          </div>

          {/* Section 2: Aging Distribution & SLA Diagnostic Panel */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left: Aging Distribution Card (2 cols) */}
            <div className="lg:col-span-2 bg-[#0A0A0A] border border-[#1A1A1A] p-6 space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-medium text-white tracking-tight">
                    Approval Aging Distribution
                  </h3>
                  <p className="text-xs text-[#718096] mt-0.5">
                    Breakdown of active pending approvals by days elapsed since
                    review request.
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-xs font-mono text-[#A68B5B]">
                    {totalPending} Total Active
                  </span>
                </div>
              </div>

              {/* Multi-Segment Visual Bar */}
              <div className="h-3 bg-[#111111] border border-[#1A1A1A] flex overflow-hidden">
                <div
                  style={{ width: `${agingBreakdown.onTrack.pct}%` }}
                  className="bg-[#4A9079] h-full transition-all duration-500"
                  title={`0-3 Days: ${agingBreakdown.onTrack.count} (${agingBreakdown.onTrack.pct}%)`}
                />
                <div
                  style={{ width: `${agingBreakdown.approaching.pct}%` }}
                  className="bg-[#A68B5B] h-full transition-all duration-500"
                  title={`4-7 Days: ${agingBreakdown.approaching.count} (${agingBreakdown.approaching.pct}%)`}
                />
                <div
                  style={{ width: `${agingBreakdown.delayed.pct}%` }}
                  className="bg-[#C4786B] h-full transition-all duration-500"
                  title={`8-14 Days: ${agingBreakdown.delayed.count} (${agingBreakdown.delayed.pct}%)`}
                />
                <div
                  style={{ width: `${agingBreakdown.critical.pct}%` }}
                  className="bg-[#9E534F] h-full transition-all duration-500"
                  title={`15+ Days: ${agingBreakdown.critical.count} (${agingBreakdown.critical.pct}%)`}
                />
              </div>

              {/* 4 Bucket Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                {/* 0-3 Days */}
                <div className="p-3 bg-[#111111] border border-[#1A1A1A]">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[10px] font-mono text-[#4A9079] uppercase">
                      0–3 Days
                    </span>
                    <span className="text-[10px] font-mono text-[#718096]">
                      {agingBreakdown.onTrack.pct}%
                    </span>
                  </div>
                  <div className="text-xl font-mono font-medium text-white">
                    {agingBreakdown.onTrack.count}
                  </div>
                  <p className="text-[10px] text-[#718096] mt-1">
                    Normal Velocity
                  </p>
                </div>

                {/* 4-7 Days */}
                <div className="p-3 bg-[#111111] border border-[#1A1A1A]">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[10px] font-mono text-[#A68B5B] uppercase">
                      4–7 Days
                    </span>
                    <span className="text-[10px] font-mono text-[#718096]">
                      {agingBreakdown.approaching.pct}%
                    </span>
                  </div>
                  <div className="text-xl font-mono font-medium text-white">
                    {agingBreakdown.approaching.count}
                  </div>
                  <p className="text-[10px] text-[#718096] mt-1">
                    Approaching SLA
                  </p>
                </div>

                {/* 8-14 Days */}
                <div className="p-3 bg-[#111111] border border-[#1A1A1A]">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[10px] font-mono text-[#C4786B] uppercase">
                      8–14 Days
                    </span>
                    <span className="text-[10px] font-mono text-[#718096]">
                      {agingBreakdown.delayed.pct}%
                    </span>
                  </div>
                  <div className="text-xl font-mono font-medium text-white">
                    {agingBreakdown.delayed.count}
                  </div>
                  <p className="text-[10px] text-[#718096] mt-1">
                    Delayed ({">"} 7d)
                  </p>
                </div>

                {/* 15+ Days */}
                <div className="p-3 bg-[#111111] border border-[#1A1A1A]">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[10px] font-mono text-[#9E534F] uppercase">
                      15+ Days
                    </span>
                    <span className="text-[10px] font-mono text-[#718096]">
                      {agingBreakdown.critical.pct}%
                    </span>
                  </div>
                  <div className="text-xl font-mono font-medium text-white">
                    {agingBreakdown.critical.count}
                  </div>
                  <p className="text-[10px] text-[#718096] mt-1">
                    Critical Overdue
                  </p>
                </div>
              </div>
            </div>

            {/* Right: AI Diagnostic Insights & SLA Recommendation */}
            <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-6 flex flex-col justify-between space-y-4">
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <Sparkles className="h-4 w-4 text-[#A68B5B]" />
                  <h3 className="text-sm font-medium text-white">
                    Workflow Intelligence
                  </h3>
                </div>
                <p className="text-xs text-[#718096] leading-relaxed">
                  Real-time analysis of approval cycle times against
                  construction SLA targets.
                </p>
              </div>

              <div className="space-y-3">
                <div className="p-3 bg-[#111111] border border-[#1A1A1A] space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#A0AEC0] font-medium">
                      SLA Compliance Health
                    </span>
                    <span
                      className={`font-mono text-xs font-medium ${
                        isTurnaroundWithinSla
                          ? "text-[#4A9079]"
                          : "text-[#C4786B]"
                      }`}
                    >
                      {summary.avgTurnaroundDays > 0
                        ? `${Math.max(0, Math.round((summary.targetTurnaroundDays / Math.max(1, summary.avgTurnaroundDays)) * 100))}%`
                        : "100%"}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#718096]">
                    Target turnaround is <strong>5.0 days</strong>. Average
                    review time across the project is currently{" "}
                    <strong>{summary.avgTurnaroundDays} days</strong>.
                  </p>
                </div>

                <div className="p-3 bg-[#111111] border border-[#1A1A1A] space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs text-[#A68B5B] font-medium">
                    <Bell className="h-3.5 w-3.5" />
                    <span>Automated Escalation</span>
                  </div>
                  <p className="text-[11px] text-[#718096]">
                    Clicking &ldquo;Send Stalled Reminders&rdquo; will dispatch
                    priority notifications to assigned reviewers and admins for
                    any review pending 5+ days.
                  </p>
                </div>
              </div>

              <Link
                to={
                  activeProject
                    ? `/projects/${activeProject.id}/document-versions`
                    : "/documents"
                }
                className="inline-flex items-center justify-center gap-1.5 py-2 px-3 border border-[#1A1A1A] text-xs font-mono text-[#A68B5B] hover:bg-[#111111] transition-colors"
              >
                Inspect Document Versions{" "}
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          {/* Section 3: Reviewer Bottlenecks Leaderboard & Table */}
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] overflow-hidden">
            {/* Header & Filter Controls */}
            <div className="p-5 border-b border-[#1A1A1A] flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-medium text-white tracking-tight">
                  Reviewer Queue & Bottleneck Matrix
                </h3>
                <p className="text-xs text-[#718096] mt-0.5">
                  Ranked by total pending document reviews and SLA delay
                  frequency.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {/* Search */}
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#4A5568]" />
                  <input
                    type="text"
                    placeholder="Search reviewer or role..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="bg-[#111111] border border-[#1A1A1A] pl-8 pr-3 py-1.5 text-xs text-white placeholder-[#4A5568] focus:outline-none focus:border-[#A68B5B] w-48"
                  />
                </div>

                {/* Role Filter */}
                <div className="flex items-center gap-1 bg-[#111111] border border-[#1A1A1A] p-1">
                  {ROLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      onClick={() => setRoleFilter(opt.value)}
                      className={`px-2.5 py-1 text-[11px] font-mono transition-colors ${
                        roleFilter === opt.value
                          ? "bg-[#A68B5B] text-[#0A0A0A] font-medium"
                          : "text-[#718096] hover:text-white"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Table */}
            {filteredReviewers.length === 0 ? (
              <div className="p-12 text-center">
                <FileText className="h-8 w-8 text-[#4A5568] mx-auto mb-3" />
                <h4 className="text-sm font-medium text-white mb-1">
                  No Reviewer Bottlenecks Found
                </h4>
                <p className="text-xs text-[#718096]">
                  {searchQuery || roleFilter !== "ALL"
                    ? "No reviewers matched the search or role filter criteria."
                    : "No document approvals are currently pending review."}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#111111] border-b border-[#1A1A1A] text-[10px] font-mono uppercase tracking-wider text-[#718096]">
                    <tr>
                      <th className="py-3 px-4">Reviewer</th>
                      <th className="py-3 px-4">Role</th>
                      <th className="py-3 px-4 text-center">Pending Queue</th>
                      <th className="py-3 px-4 text-center">
                        Delayed ({">"} 7d)
                      </th>
                      <th className="py-3 px-4 text-center">
                        Avg Days Pending
                      </th>
                      <th className="py-3 px-4">Backlog Share</th>
                      <th className="py-3 px-4 text-right">Risk Level</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1A1A1A]">
                    {filteredReviewers.map((rev, idx) => (
                      <tr
                        key={rev.reviewerId || rev.reviewerRole || idx}
                        className="hover:bg-[#111111]/50 transition-colors"
                      >
                        {/* Reviewer Name */}
                        <td className="py-3.5 px-4 font-medium text-white flex items-center gap-2">
                          <div className="w-6 h-6 rounded-full bg-[#1A1A1A] border border-[#2D3748] flex items-center justify-center text-[10px] font-mono text-[#A68B5B]">
                            {(rev.reviewerName || rev.reviewerRole || "U")
                              .charAt(0)
                              .toUpperCase()}
                          </div>
                          <span>
                            {rev.reviewerName || "Unassigned Reviewer"}
                          </span>
                        </td>

                        {/* Role */}
                        <td className="py-3.5 px-4">
                          <span className="px-2 py-0.5 bg-[#111111] border border-[#1A1A1A] text-[11px] font-mono text-[#A0AEC0] uppercase">
                            {rev.reviewerRole || "General"}
                          </span>
                        </td>

                        {/* Pending Queue */}
                        <td className="py-3.5 px-4 text-center">
                          <span className="font-mono text-white font-medium text-sm">
                            {rev.totalPending}
                          </span>
                        </td>

                        {/* Delayed (>7d) */}
                        <td className="py-3.5 px-4 text-center">
                          {rev.delayedCount > 0 ? (
                            <span className="px-2 py-0.5 bg-[#C4786B]/10 border border-[#C4786B]/30 text-[#C4786B] font-mono font-medium">
                              {rev.delayedCount} stalled
                            </span>
                          ) : (
                            <span className="font-mono text-[#4A9079]">0</span>
                          )}
                        </td>

                        {/* Avg Days Pending */}
                        <td className="py-3.5 px-4 text-center font-mono">
                          <span
                            className={
                              rev.avgDaysPending > 7
                                ? "text-[#C4786B] font-medium"
                                : rev.avgDaysPending > 4
                                  ? "text-[#A68B5B]"
                                  : "text-[#4A9079]"
                            }
                          >
                            {rev.avgDaysPending}d
                          </span>
                        </td>

                        {/* Backlog Share Bar */}
                        <td className="py-3.5 px-4 min-w-[140px]">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-1.5 bg-[#111111] border border-[#1A1A1A] overflow-hidden">
                              <div
                                style={{ width: `${rev.backlogShare}%` }}
                                className={`h-full ${
                                  rev.riskLevel === "critical"
                                    ? "bg-[#9E534F]"
                                    : rev.riskLevel === "high"
                                      ? "bg-[#C4786B]"
                                      : rev.riskLevel === "medium"
                                        ? "bg-[#A68B5B]"
                                        : "bg-[#4A9079]"
                                }`}
                              />
                            </div>
                            <span className="text-[10px] font-mono text-[#718096] w-7 text-right">
                              {rev.backlogShare}%
                            </span>
                          </div>
                        </td>

                        {/* Risk Level Badge */}
                        <td className="py-3.5 px-4 text-right">
                          <span
                            className={`px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider ${
                              rev.riskLevel === "critical"
                                ? "bg-[#9E534F]/20 text-[#9E534F] border border-[#9E534F]/40"
                                : rev.riskLevel === "high"
                                  ? "bg-[#C4786B]/20 text-[#C4786B] border border-[#C4786B]/40"
                                  : rev.riskLevel === "medium"
                                    ? "bg-[#A68B5B]/20 text-[#A68B5B] border border-[#A68B5B]/40"
                                    : "bg-[#4A9079]/20 text-[#4A9079] border border-[#4A9079]/40"
                            }`}
                          >
                            {rev.riskLevel}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
