import type { CreateDailyReportInput } from "@pillar/shared";
import {
  Plus,
  Calendar,
  CloudSun,
  Users,
  FileText,
  CheckCircle,
  AlertTriangle,
  Download,
} from "lucide-react";

import { TableSkeleton } from "@/components/ui/TableSkeleton";
import {
  MentionTextarea,
  renderTextWithMentions,
} from "@/components/ui/MentionTextarea";
import {
  useDailyReports,
  DailyReportItem,
  sanitizeFormData,
} from "@/features/reports/hooks/useDailyReports";

export function DailyReportsPage() {
  const {
    routeProjectId,
    selectedProjectId,
    setSelectedProjectId,
    projectId,
    showCreate,
    setShowCreate,
    projects,
    isLoading,
    reports,
    fieldIntelligence,
    execSummary,
    setExecSummary,
    execSummaryMutation,
    createMutation,
    signOffMutation,
    signingOffId,
    canSignOff,
    handleDownloadPdf,
  } = useDailyReports();

  return (
    <div className="max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-10">
        <div>
          <p className="text-xs tracking-[0.2em] text-[#A68B5B] uppercase mb-3">
            Field Reports & Intelligence
          </p>
          <h1 className="text-3xl font-medium text-white tracking-tight">
            Daily Reports & Owner Intelligence
          </h1>
        </div>
        <div className="flex items-center gap-3">
          {projectId && (
            <button
              onClick={() => execSummaryMutation.mutate()}
              disabled={execSummaryMutation.isPending}
              className="inline-flex items-center gap-2 px-4 py-2.5 border border-[#A68B5B] text-[#A68B5B] text-xs font-medium tracking-[0.1em] uppercase hover:bg-[#A68B5B] hover:text-[#0A0A0A] transition-all duration-300"
            >
              {execSummaryMutation.isPending
                ? "Generating..."
                : "Generate Owner Weekly Summary"}
            </button>
          )}
          <button
            onClick={() => setShowCreate(true)}
            disabled={!projectId}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#A68B5B] text-[#0A0A0A] text-xs font-medium tracking-[0.1em] uppercase hover:bg-[#8A7048] disabled:opacity-40 disabled:cursor-not-allowed transition-colors duration-300"
          >
            <Plus className="h-4 w-4" strokeWidth={1.5} />
            New Report
          </button>
        </div>
      </div>

      {/* Field Intelligence Rollup Metrics Banner */}
      {projectId && fieldIntelligence && (
        <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-5 mb-8">
          <div className="flex justify-between items-center border-b border-[#1A1A1A] pb-3 mb-4">
            <div>
              <h3 className="text-xs font-semibold text-white uppercase tracking-wider">
                Field Intelligence Rollup (30-Day Window)
              </h3>
              <p className="text-[11px] text-[#718096]">
                Site labor, supervisor sign-offs, weather delays, and concrete
                pours.
              </p>
            </div>
            <span className="text-xs text-[#A68B5B] font-mono">
              Sign-Off Rate: {fieldIntelligence.signOffCompliancePercent}%
            </span>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-4 text-xs">
            <div>
              <span className="text-[#718096] block">Reports Logged</span>
              <span className="text-white font-medium text-sm">
                {fieldIntelligence.totalReportsLogged} (
                {fieldIntelligence.signedOffCount} Signed)
              </span>
            </div>
            <div>
              <span className="text-[#718096] block">Est. Labor Hours</span>
              <span className="text-white font-medium text-sm">
                {fieldIntelligence.estimatedLaborHours} hrs (
                {fieldIntelligence.totalWorkerHeadcount} workers)
              </span>
            </div>
            <div>
              <span className="text-[#718096] block">Weather Delay</span>
              <span
                className={
                  fieldIntelligence.weatherDelayDays > 0
                    ? "text-[#9E534F] font-medium text-sm"
                    : "text-white font-medium text-sm"
                }
              >
                {fieldIntelligence.weatherDelayDays} days (
                {fieldIntelligence.totalHoursLostToWeather} hrs lost)
              </span>
            </div>
            <div>
              <span className="text-[#718096] block">Concrete Pours</span>
              <span className="text-white font-medium text-sm">
                {fieldIntelligence.concretePoursVolumeCY} CY
              </span>
            </div>
            <div>
              <span className="text-[#718096] block">Safety Incidents</span>
              <span
                className={
                  fieldIntelligence.safetyIncidentsCount > 0
                    ? "text-[#9E534F] font-medium text-sm"
                    : "text-[#4A9079] font-medium text-sm"
                }
              >
                {fieldIntelligence.safetyIncidentsCount} logged
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Executive Summary Modal */}
      {execSummary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] w-full max-w-2xl max-h-[85vh] overflow-y-auto p-6 space-y-4">
            <div className="flex justify-between items-center border-b border-[#1A1A1A] pb-3">
              <h2 className="text-lg font-semibold text-white">
                Owner / Executive Weekly Report
              </h2>
              <button
                onClick={() => setExecSummary(null)}
                className="text-[#718096] hover:text-white text-sm"
              >
                Close ✕
              </button>
            </div>

            <div className="p-4 bg-[#111111] border border-[#222222] rounded space-y-2">
              <p className="text-xs text-[#A68B5B] font-mono">
                Window: {execSummary.reportDateRange.startDate} to{" "}
                {execSummary.reportDateRange.endDate}
              </p>
              <p className="text-xs text-white leading-relaxed">
                {execSummary.executiveSummary}
              </p>
            </div>

            <div>
              <h4 className="text-xs font-semibold text-white uppercase tracking-wider mb-2">
                Key Progress Highlights
              </h4>
              <ul className="list-disc list-inside text-xs text-[#E1E1E1] space-y-1">
                {execSummary.highlights.map((h, i) => (
                  <li key={i}>{h}</li>
                ))}
              </ul>
            </div>

            {execSummary.activeRiskFlags.length > 0 && (
              <div className="p-3 bg-red-950/20 border border-red-900/40 rounded space-y-1">
                <h4 className="text-xs font-semibold text-red-400">
                  Critical Risk Area Flags:
                </h4>
                <ul className="list-disc list-inside text-xs text-red-200 space-y-0.5">
                  {execSummary.activeRiskFlags.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="pt-3 border-t border-[#1A1A1A] flex justify-end">
              <button
                onClick={() => setExecSummary(null)}
                className="px-4 py-2 bg-[#A68B5B] text-[#0A0A0A] text-xs font-medium uppercase tracking-wider"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Project Selector (only on top-level /daily-reports route) */}
      {!routeProjectId && (
        <div className="mb-8">
          <label className="block text-xs font-medium text-[#E1E1E1] tracking-wide uppercase mb-2">
            Select Project
          </label>
          <select
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            className="w-full max-w-md px-4 py-2.5 bg-[#0A0A0A] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B]/50 transition-colors"
          >
            <option value="">Choose a project...</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {!projectId ? (
        <div className="text-center py-16 bg-[#0A0A0A] border border-[#1A1A1A]">
          <FileText
            className="h-12 w-12 text-[#2A2A2A] mx-auto mb-4"
            strokeWidth={1}
          />
          <h3 className="font-medium text-white mb-2">
            Select a project to view reports
          </h3>
          <p className="text-[#4A5568] text-sm">
            Choose a project from the dropdown above.
          </p>
        </div>
      ) : isLoading ? (
        <TableSkeleton columns={5} rows={4} />
      ) : reports.length === 0 ? (
        <div className="text-center py-16 bg-[#0A0A0A] border border-[#1A1A1A]">
          <FileText
            className="h-12 w-12 text-[#2A2A2A] mx-auto mb-4"
            strokeWidth={1}
          />
          <h3 className="font-medium text-white mb-2">No reports yet</h3>
          <p className="text-[#4A5568] text-sm">
            Create your first daily report.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {reports.map((report: DailyReportItem) => (
            <div
              key={report.id}
              className="group bg-[#0A0A0A] border border-[#1A1A1A] p-5 hover:border-[#2A2A2A] transition-all duration-500"
            >
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 border border-[#2A2A2A] flex items-center justify-center text-[#A68B5B]">
                    <Calendar className="h-5 w-5" strokeWidth={1.5} />
                  </div>
                  <div>
                    <p className="font-medium text-white">
                      {new Date(report.reportDate).toLocaleDateString("en-US", {
                        weekday: "long",
                        year: "numeric",
                        month: "long",
                        day: "numeric",
                      })}
                    </p>
                    <p className="text-xs text-[#4A5568] mt-0.5">
                      By {report.author?.name || "Unknown"}
                    </p>
                  </div>
                </div>
                {report.supervisorSignOff ? (
                  <span className="flex items-center gap-1 px-2.5 py-1 text-xs bg-[#4A9079]/20 text-[#4A9079] tracking-wide uppercase">
                    <CheckCircle className="h-3 w-3" />
                    Signed Off
                  </span>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="flex items-center gap-1 px-2.5 py-1 text-xs bg-[#A68B5B]/20 text-[#A68B5B] tracking-wide uppercase">
                      <AlertTriangle className="h-3 w-3" />
                      Pending
                    </span>
                    {canSignOff && (
                      <button
                        onClick={() => signOffMutation.mutate(report.id)}
                        disabled={
                          signOffMutation.isPending &&
                          signingOffId === report.id
                        }
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#A68B5B] hover:bg-[#8A7048] text-[#0A0A0A] text-xs font-semibold uppercase tracking-wider transition-colors disabled:opacity-50"
                        title="Sign off on this daily report as supervisor"
                      >
                        <CheckCircle className="h-3 w-3" />
                        {signOffMutation.isPending && signingOffId === report.id
                          ? "Signing..."
                          : "Sign Off"}
                      </button>
                    )}
                  </div>
                )}

                <button
                  onClick={() => handleDownloadPdf(report.id)}
                  className="p-2 ml-4 text-[#4A5568] hover:text-white transition-colors"
                  title="Export to PDF"
                >
                  <Download className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-4 mt-4">
                {report.weather && (
                  <div className="flex items-center gap-2 text-sm text-[#4A5568]">
                    <CloudSun className="h-4 w-4" strokeWidth={1.5} />
                    {report.weather}{" "}
                    {report.temperature && `${report.temperature}°`}
                  </div>
                )}
                {report.workersCount && (
                  <div className="flex items-center gap-2 text-sm text-[#4A5568]">
                    <Users className="h-4 w-4" strokeWidth={1.5} />
                    {report.workersCount} workers
                  </div>
                )}
              </div>

              {report.workSummary && (
                <div className="mt-3 text-sm text-[#E1E1E1] whitespace-pre-wrap line-clamp-2">
                  {renderTextWithMentions(report.workSummary)}
                </div>
              )}

              {(report.photos?.length ?? 0) > 0 && (
                <div className="mt-3 flex gap-2">
                  {report.photos?.slice(0, 4).map((photo) => (
                    <img
                      key={photo.id}
                      src={photo.thumbnailUrl || photo.url}
                      alt=""
                      className="h-16 w-16 object-cover border border-[#1A1A1A]"
                    />
                  ))}
                  {(report.photos?.length ?? 0) > 4 && (
                    <div className="h-16 w-16 bg-[#1A1A1A] flex items-center justify-center text-[#4A5568] text-sm">
                      +{(report.photos?.length ?? 0) - 4}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Create Modal */}
      {showCreate && projectId && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-[#111111] border border-[#1A1A1A] w-full max-w-lg p-6">
            <h2 className="text-lg font-medium text-white mb-1">
              New Daily Report
            </h2>
            <p className="text-xs text-[#4A5568] mb-6">
              Document today's field activity
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const formData = new FormData(e.currentTarget);
                createMutation.mutate(
                  sanitizeFormData({
                    projectId: projectId!,
                    reportDate: formData.get("reportDate") as string,
                    weather: formData.get("weather") as string,
                    temperature: formData.get("temperature")
                      ? Number(formData.get("temperature"))
                      : undefined,
                    workersCount: formData.get("workersCount")
                      ? Number(formData.get("workersCount"))
                      : undefined,
                    workSummary: formData.get("workSummary") as string,
                    issues: (formData.get("issues") as string) || undefined,
                    safetyNotes:
                      (formData.get("safetyNotes") as string) || undefined,
                    photos: [],
                  }) as unknown as CreateDailyReportInput,
                );
              }}
            >
              {createMutation.isError && (
                <div className="mb-4 p-3 bg-[#9E534F]/10 border border-[#9E534F]/30 text-sm text-[#D4796E]">
                  {(
                    createMutation.error as {
                      response?: { data?: { error?: { message?: string } } };
                    }
                  )?.response?.data?.error?.message ||
                    "Failed to create report"}
                </div>
              )}
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#E1E1E1] tracking-wide uppercase mb-2">
                    Report Date *
                  </label>
                  <input
                    name="reportDate"
                    type="date"
                    required
                    defaultValue={new Date().toISOString().split("T")[0]}
                    className="w-full px-4 py-2.5 bg-[#0A0A0A] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B]/50 transition-colors [color-scheme:dark]"
                  />
                </div>
                <div className="grid grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#E1E1E1] tracking-wide uppercase mb-2">
                      Weather
                    </label>
                    <select
                      name="weather"
                      className="w-full px-4 py-2.5 bg-[#0A0A0A] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B]/50 transition-colors"
                    >
                      <option value="">Select</option>
                      <option value="sunny">Sunny</option>
                      <option value="cloudy">Cloudy</option>
                      <option value="rainy">Rainy</option>
                      <option value="snowy">Snowy</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#E1E1E1] tracking-wide uppercase mb-2">
                      Temp (°F)
                    </label>
                    <input
                      name="temperature"
                      type="number"
                      className="w-full px-4 py-2.5 bg-transparent border border-[#1A1A1A] text-white text-sm placeholder:text-[#4A5568] focus:outline-none focus:border-[#A68B5B]/50 transition-colors"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#E1E1E1] tracking-wide uppercase mb-2">
                      Workers
                    </label>
                    <input
                      name="workersCount"
                      type="number"
                      min="0"
                      className="w-full px-4 py-2.5 bg-transparent border border-[#1A1A1A] text-white text-sm placeholder:text-[#4A5568] focus:outline-none focus:border-[#A68B5B]/50 transition-colors"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#E1E1E1] tracking-wide uppercase mb-2">
                    Work Summary
                  </label>
                  <MentionTextarea
                    projectId={projectId!}
                    name="workSummary"
                    rows={3}
                    className="w-full px-4 py-2.5 bg-transparent border border-[#1A1A1A] text-white text-sm placeholder:text-[#4A5568] focus:outline-none focus:border-[#A68B5B]/50 transition-colors resize-none"
                    placeholder="Describe work completed today... (use @ to mention)"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#E1E1E1] tracking-wide uppercase mb-2">
                    Issues/Delays
                  </label>
                  <MentionTextarea
                    projectId={projectId!}
                    name="issues"
                    rows={2}
                    className="w-full px-4 py-2.5 bg-transparent border border-[#1A1A1A] text-white text-sm placeholder:text-[#4A5568] focus:outline-none focus:border-[#A68B5B]/50 transition-colors resize-none"
                    placeholder="Any issues or delays encountered... (use @ to mention)"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#E1E1E1] tracking-wide uppercase mb-2">
                    Safety Notes
                  </label>
                  <MentionTextarea
                    projectId={projectId!}
                    name="safetyNotes"
                    rows={2}
                    className="w-full px-4 py-2.5 bg-transparent border border-[#1A1A1A] text-white text-sm placeholder:text-[#4A5568] focus:outline-none focus:border-[#A68B5B]/50 transition-colors resize-none"
                    placeholder="Safety observations... (use @ to mention)"
                  />
                </div>
              </div>
              <div className="flex gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="flex-1 py-2.5 border border-[#1A1A1A] text-[#E1E1E1] text-sm hover:bg-[#111111]/[0.03] hover:border-[#2A2A2A] transition-all duration-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="flex-1 py-2.5 bg-[#A68B5B] text-[#0A0A0A] text-sm font-medium hover:bg-[#8A7048] disabled:opacity-50 transition-colors duration-300"
                >
                  {createMutation.isPending ? "Creating..." : "Create Report"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
