import { useState } from "react";
import { Link } from "react-router-dom";
import {
  FileText,
  Calendar,
  Download,
  Plus,
  RefreshCw,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  FolderKanban,
  FileCheck,
  Building2,
  X,
  ShieldCheck,
  Eye,
} from "lucide-react";
import { useOwnerReports } from "@/features/reports/hooks/useOwnerReports";
import { TableSkeleton } from "@/components/ui/TableSkeleton";
import type { OwnerReportStatus } from "@pillar/shared";

const STATUS_CONFIG: Record<
  OwnerReportStatus,
  {
    label: string;
    bg: string;
    border: string;
    text: string;
    icon: typeof CheckCircle2;
  }
> = {
  COMPLETED: {
    label: "Ready for Download",
    bg: "bg-[#4A9079]/15",
    border: "border-[#4A9079]/30",
    text: "text-[#4A9079]",
    icon: CheckCircle2,
  },
  GENERATING: {
    label: "Compiling PDF...",
    bg: "bg-[#A68B5B]/15",
    border: "border-[#A68B5B]/30",
    text: "text-[#A68B5B]",
    icon: Loader2,
  },
  DRAFT_PENDING: {
    label: "Queued for Generation",
    bg: "bg-[#6B8EC4]/15",
    border: "border-[#6B8EC4]/30",
    text: "text-[#6B8EC4]",
    icon: Clock,
  },
  FAILED: {
    label: "Generation Failed",
    bg: "bg-[#9E534F]/15",
    border: "border-[#9E534F]/30",
    text: "text-[#9E534F]",
    icon: AlertTriangle,
  },
};

function formatDate(date: string | Date | undefined | null) {
  if (!date) return "N/A";
  const d = new Date(date);
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatDateTime(date: string | Date | undefined | null) {
  if (!date) return "N/A";
  const d = new Date(date);
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function OwnerReportsPage() {
  const {
    routeProjectId,
    selectedProjectId,
    setSelectedProjectId,
    projectId,
    projects,
    isProjectsLoading,
    reports,
    isLoading,
    isFetching,
    refetch,
    showCreateModal,
    setShowCreateModal,
    previewReport,
    setPreviewReport,
    createMutation,
  } = useOwnerReports();

  // Create Modal Form State
  const [startDate, setStartDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return d.toISOString().split("T")[0]!;
  });
  const [endDate, setEndDate] = useState<string>(() => {
    return new Date().toISOString().split("T")[0]!;
  });

  const handleApplyPreset = (days: number) => {
    const end = new Date();
    const start = new Date();
    start.setDate(start.getDate() - days);
    setStartDate(start.toISOString().split("T")[0]!);
    setEndDate(end.toISOString().split("T")[0]!);
  };

  const handleGenerate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!startDate || !endDate) return;
    createMutation.mutate({
      startDate: new Date(startDate).toISOString(),
      endDate: new Date(endDate).toISOString(),
    });
  };

  // KPI calculations
  const totalReports = reports.length;
  const completedReports = reports.filter(
    (r) => r.status === "COMPLETED",
  ).length;
  const generatingReports = reports.filter(
    (r) => r.status === "GENERATING" || r.status === "DRAFT_PENDING",
  ).length;
  const latestReport = reports[0];

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#1A1A1A] pb-6">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[10px] tracking-[0.2em] font-bold text-[#A68B5B] uppercase">
              Field Reports & Stakeholder Intelligence
            </span>
            {routeProjectId && (
              <span className="text-[#4A5568] text-xs">/ Project Reports</span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight flex items-center gap-3">
            <Building2 className="h-7 w-7 text-[#A68B5B]" />
            Owner Weekly Reports
          </h1>
          <p className="text-sm text-[#888] mt-1 max-w-3xl">
            Auto-generate comprehensive executive digests synthesizing weather
            delays, task milestones, safety incidents, change orders, expenses,
            and site photos for project owners.
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Project selector */}
          <div className="flex items-center gap-2">
            <FolderKanban className="h-3.5 w-3.5 text-[#888]" />
            <select
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              disabled={isProjectsLoading}
              className="bg-[#0D0D0D] border border-[#222] text-xs text-white px-3 py-2 rounded focus:outline-none focus:border-[#A68B5B]"
            >
              {projects.length === 0 && (
                <option value="">No projects available</option>
              )}
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={() => refetch()}
            disabled={isFetching}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-[#151515] hover:bg-[#1F1F1F] border border-[#262626] rounded transition-colors disabled:opacity-50"
            title="Refresh Reports"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isFetching ? "animate-spin text-[#A68B5B]" : "text-[#888]"}`}
            />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          <button
            onClick={() => setShowCreateModal(true)}
            disabled={!projectId}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-black bg-[#A68B5B] hover:bg-[#B89C6C] rounded transition-colors disabled:opacity-50 shadow-md"
          >
            <Plus className="h-4 w-4" />
            <span>Generate Owner Report</span>
          </button>
        </div>
      </div>

      {/* Reports Sub-Navigation Tabs */}
      <div className="flex items-center gap-1 border-b border-[#1A1A1A] pb-2 overflow-x-auto">
        <Link
          to={projectId ? `/projects/${projectId}/reports` : "/daily-reports"}
          className="px-3.5 py-1.5 text-xs font-medium text-[#718096] hover:text-white rounded transition-colors"
        >
          Daily Logs & Field Feed
        </Link>
        <Link
          to={
            projectId
              ? `/projects/${projectId}/reports/progress`
              : "/daily-reports"
          }
          className="px-3.5 py-1.5 text-xs font-medium text-[#718096] hover:text-white rounded transition-colors"
        >
          Progress Reports
        </Link>
        <Link
          to={
            projectId
              ? `/projects/${projectId}/weather-delays`
              : "/daily-reports"
          }
          className="px-3.5 py-1.5 text-xs font-medium text-[#718096] hover:text-white rounded transition-colors"
        >
          Weather Delays
        </Link>
        <Link
          to={
            projectId
              ? `/projects/${projectId}/owner-reports`
              : "/owner-reports"
          }
          className="px-3.5 py-1.5 text-xs font-semibold text-[#A68B5B] bg-[#1A1A1A] rounded border border-[#262626]"
        >
          Owner Weekly Reports
        </Link>
      </div>

      {/* KPI Summary Scorecard */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0D0D0D] border border-[#1A1A1A] p-5 rounded">
          <span className="text-[10px] tracking-widest text-[#888] uppercase font-bold">
            Total Owner Reports
          </span>
          <p className="text-2xl font-bold text-white mt-1">{totalReports}</p>
          <p className="text-xs text-[#555] mt-1">
            Generated for current project
          </p>
        </div>

        <div className="bg-[#0D0D0D] border border-[#1A1A1A] p-5 rounded">
          <span className="text-[10px] tracking-widest text-[#4A9079] uppercase font-bold">
            Completed & Available
          </span>
          <p className="text-2xl font-bold text-[#4A9079] mt-1">
            {completedReports}
          </p>
          <p className="text-xs text-[#555] mt-1">PDF ready for distribution</p>
        </div>

        <div className="bg-[#0D0D0D] border border-[#1A1A1A] p-5 rounded">
          <span className="text-[10px] tracking-widest text-[#A68B5B] uppercase font-bold">
            In Generation Queue
          </span>
          <p className="text-2xl font-bold text-white mt-1 flex items-center gap-2">
            {generatingReports}
            {generatingReports > 0 && (
              <Loader2 className="h-4 w-4 text-[#A68B5B] animate-spin" />
            )}
          </p>
          <p className="text-xs text-[#555] mt-1">Worker compiling data</p>
        </div>

        <div className="bg-[#0D0D0D] border border-[#1A1A1A] p-5 rounded">
          <span className="text-[10px] tracking-widest text-[#6B8EC4] uppercase font-bold">
            Latest Period
          </span>
          <p className="text-sm font-semibold text-white mt-1 truncate">
            {latestReport
              ? `${formatDate(latestReport.startDate)} - ${formatDate(latestReport.endDate)}`
              : "No reports yet"}
          </p>
          <p className="text-xs text-[#555] mt-1">
            {latestReport
              ? `Generated ${formatDate(latestReport.createdAt)}`
              : "Generate first report"}
          </p>
        </div>
      </div>

      {/* Reports Table Section */}
      <div className="bg-[#0D0D0D] border border-[#1A1A1A] rounded overflow-hidden">
        <div className="p-4 border-b border-[#1A1A1A] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-[#A68B5B]" />
            <h3 className="text-sm font-semibold text-white">
              Owner Weekly Report Archive
            </h3>
          </div>
          <span className="text-xs text-[#666]">
            {reports.length} report{reports.length === 1 ? "" : "s"} logged
          </span>
        </div>

        {isLoading ? (
          <div className="p-4">
            <TableSkeleton rows={5} />
          </div>
        ) : reports.length === 0 ? (
          <div className="py-16 px-4 text-center">
            <Building2 className="h-12 w-12 text-[#2A2A2A] mx-auto mb-3" />
            <h4 className="text-base font-medium text-white mb-1">
              No Owner Weekly Reports Generated
            </h4>
            <p className="text-xs text-[#666] max-w-md mx-auto mb-6">
              Owner Weekly Reports aggregate weather delays, completed task
              milestones, safety records, change orders, expenses, and photos
              into a polished executive PDF.
            </p>
            <button
              onClick={() => setShowCreateModal(true)}
              disabled={!projectId}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-black bg-[#A68B5B] hover:bg-[#B89C6C] rounded transition-colors shadow"
            >
              <Plus className="h-4 w-4" />
              <span>Generate First Owner Report</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#1A1A1A] bg-[#0A0A0A] text-[#666] font-bold tracking-wider uppercase text-[10px]">
                  <th className="py-3.5 px-4">Reporting Period</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Generated At</th>
                  <th className="py-3.5 px-4">Document File</th>
                  <th className="py-3.5 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#141414]">
                {reports.map((report) => {
                  const statusInfo =
                    STATUS_CONFIG[report.status] || STATUS_CONFIG.DRAFT_PENDING;
                  const StatusIcon = statusInfo.icon;
                  const isReady =
                    report.status === "COMPLETED" &&
                    Boolean(report.documentUrl);

                  return (
                    <tr
                      key={report.id}
                      className="hover:bg-[#111] transition-colors group cursor-pointer"
                      onClick={() => setPreviewReport(report)}
                    >
                      {/* Period */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <Calendar className="h-3.5 w-3.5 text-[#A68B5B] shrink-0" />
                          <span className="font-semibold text-white group-hover:text-[#A68B5B] transition-colors">
                            {formatDate(report.startDate)} →{" "}
                            {formatDate(report.endDate)}
                          </span>
                        </div>
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-bold uppercase rounded border ${statusInfo.bg} ${statusInfo.border} ${statusInfo.text}`}
                        >
                          <StatusIcon
                            className={`h-3 w-3 ${report.status === "GENERATING" ? "animate-spin" : ""}`}
                          />
                          <span>{statusInfo.label}</span>
                        </span>
                      </td>

                      {/* Created At */}
                      <td className="py-3.5 px-4 text-[#888]">
                        {formatDateTime(report.createdAt)}
                      </td>

                      {/* Document File */}
                      <td className="py-3.5 px-4">
                        {isReady ? (
                          <a
                            href={report.documentUrl || "#"}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1.5 text-xs text-[#4A9079] hover:text-[#5FB095] transition-colors font-medium"
                          >
                            <FileCheck className="h-3.5 w-3.5" />
                            <span>
                              owner-report-{report.id.substring(0, 8)}.pdf
                            </span>
                          </a>
                        ) : report.status === "GENERATING" ||
                          report.status === "DRAFT_PENDING" ? (
                          <span className="text-xs text-[#A68B5B] flex items-center gap-1">
                            <Loader2 className="h-3 w-3 animate-spin" />
                            Processing PDF...
                          </span>
                        ) : (
                          <span className="text-xs text-[#666]">
                            Unavailable
                          </span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-center">
                        <div
                          className="inline-flex items-center gap-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {isReady && (
                            <a
                              href={report.documentUrl || "#"}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 bg-[#161616] hover:bg-[#222] border border-[#2A2A2A] text-[#4A9079] hover:text-white rounded transition-colors"
                              title="Download PDF Document"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </a>
                          )}
                          <button
                            onClick={() => setPreviewReport(report)}
                            className="p-1.5 bg-[#161616] hover:bg-[#222] border border-[#2A2A2A] text-[#888] hover:text-white rounded transition-colors"
                            title="Inspect Report Metadata"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Generate Report Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-[#0D0D0D] border border-[#222] rounded-lg max-w-lg w-full p-6 relative shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-[#1A1A1A] pb-4">
              <div className="flex items-center gap-2">
                <Building2 className="h-5 w-5 text-[#A68B5B]" />
                <h3 className="text-base font-semibold text-white">
                  Compile Owner Weekly Report
                </h3>
              </div>
              <button
                onClick={() => setShowCreateModal(false)}
                className="text-[#666] hover:text-white transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleGenerate} className="space-y-4">
              {/* Presets */}
              <div>
                <label className="text-[10px] tracking-widest text-[#888] uppercase font-bold block mb-2">
                  Select Period Preset
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => handleApplyPreset(7)}
                    className="px-3 py-2 text-xs bg-[#141414] hover:bg-[#1F1F1F] border border-[#242424] text-white rounded transition-colors"
                  >
                    Past 7 Days
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyPreset(14)}
                    className="px-3 py-2 text-xs bg-[#141414] hover:bg-[#1F1F1F] border border-[#242424] text-white rounded transition-colors"
                  >
                    Past 14 Days
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyPreset(30)}
                    className="px-3 py-2 text-xs bg-[#141414] hover:bg-[#1F1F1F] border border-[#242424] text-white rounded transition-colors"
                  >
                    Past 30 Days
                  </button>
                </div>
              </div>

              {/* Date pickers */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] tracking-widest text-[#888] uppercase font-bold block mb-1.5">
                    Start Date
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full bg-[#141414] border border-[#242424] text-xs text-white px-3 py-2 rounded focus:outline-none focus:border-[#A68B5B]"
                  />
                </div>
                <div>
                  <label className="text-[10px] tracking-widest text-[#888] uppercase font-bold block mb-1.5">
                    End Date
                  </label>
                  <input
                    type="date"
                    required
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full bg-[#141414] border border-[#242424] text-xs text-white px-3 py-2 rounded focus:outline-none focus:border-[#A68B5B]"
                  />
                </div>
              </div>

              {/* Info summary card */}
              <div className="p-3.5 bg-[#121212] border border-[#1E1E1E] rounded text-xs text-[#888] space-y-1.5">
                <span className="font-semibold text-white block">
                  Included in this Owner Report:
                </span>
                <ul className="list-disc list-inside space-y-0.5 text-[11px] text-[#AAA]">
                  <li>Weather delay logs & hours lost</li>
                  <li>Schedule task progress & milestone statuses</li>
                  <li>Safety incident reports & safety metrics</li>
                  <li>Approved & pending change orders</li>
                  <li>Weekly expense totals & financial snapshot</li>
                  <li>Recent progress photos with captions</li>
                </ul>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#1A1A1A]">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-[#888] hover:text-white transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending || !startDate || !endDate}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-black bg-[#A68B5B] hover:bg-[#B89C6C] rounded transition-colors disabled:opacity-50 shadow"
                >
                  {createMutation.isPending ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Dispatching Job...</span>
                    </>
                  ) : (
                    <>
                      <Plus className="h-3.5 w-3.5" />
                      <span>Compile Report</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Report Preview / Inspection Drawer */}
      {previewReport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-[#0D0D0D] border border-[#222] rounded-lg max-w-lg w-full p-6 relative shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-[#1A1A1A] pb-4">
              <div className="flex items-center gap-2">
                <FileText className="h-5 w-5 text-[#A68B5B]" />
                <h3 className="text-base font-semibold text-white">
                  Owner Weekly Report Details
                </h3>
              </div>
              <button
                onClick={() => setPreviewReport(null)}
                className="text-[#666] hover:text-white transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div className="p-4 bg-[#121212] border border-[#1F1F1F] rounded space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-[#888]">Report ID</span>
                  <span className="font-mono text-white text-[11px]">
                    {previewReport.id}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-[#888]">Reporting Period</span>
                  <span className="font-semibold text-white">
                    {formatDate(previewReport.startDate)} →{" "}
                    {formatDate(previewReport.endDate)}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-[#888]">Generation Status</span>
                  <span
                    className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded border ${
                      STATUS_CONFIG[previewReport.status]?.bg
                    } ${STATUS_CONFIG[previewReport.status]?.border} ${
                      STATUS_CONFIG[previewReport.status]?.text
                    }`}
                  >
                    {STATUS_CONFIG[previewReport.status]?.label}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-[#888]">Created At</span>
                  <span className="text-white">
                    {formatDateTime(previewReport.createdAt)}
                  </span>
                </div>
              </div>

              {previewReport.status === "COMPLETED" &&
              previewReport.documentUrl ? (
                <div className="p-4 bg-[#4A9079]/10 border border-[#4A9079]/30 rounded space-y-3">
                  <div className="flex items-center gap-2 text-[#4A9079] font-semibold">
                    <ShieldCheck className="h-4 w-4" />
                    <span>Official PDF Document Generated</span>
                  </div>
                  <p className="text-[#888] text-[11px]">
                    This compiled PDF contains verified site operations data and
                    is ready to be shared with the project owner and
                    stakeholders.
                  </p>
                  <a
                    href={previewReport.documentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 w-full px-4 py-2 text-xs font-semibold text-black bg-[#4A9079] hover:bg-[#5FB095] rounded transition-colors shadow"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download PDF Document</span>
                  </a>
                </div>
              ) : previewReport.status === "GENERATING" ||
                previewReport.status === "DRAFT_PENDING" ? (
                <div className="p-4 bg-[#A68B5B]/10 border border-[#A68B5B]/30 rounded space-y-2">
                  <div className="flex items-center gap-2 text-[#A68B5B] font-semibold">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Document Generation in Progress</span>
                  </div>
                  <p className="text-[#888] text-[11px]">
                    The background worker is currently aggregating financial,
                    schedule, and field logs into the final PDF. This page will
                    automatically update once ready.
                  </p>
                </div>
              ) : (
                <div className="p-4 bg-[#9E534F]/10 border border-[#9E534F]/30 rounded space-y-2">
                  <div className="flex items-center gap-2 text-[#9E534F] font-semibold">
                    <AlertTriangle className="h-4 w-4" />
                    <span>Generation Failed</span>
                  </div>
                  <p className="text-[#888] text-[11px]">
                    An error occurred during report generation. You may
                    re-trigger report compilation using the Generate button.
                  </p>
                </div>
              )}
            </div>

            <div className="flex justify-end pt-3 border-t border-[#1A1A1A]">
              <button
                onClick={() => setPreviewReport(null)}
                className="px-4 py-2 text-xs font-semibold text-[#888] hover:text-white transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
