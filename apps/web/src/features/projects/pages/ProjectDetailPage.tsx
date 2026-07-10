import { useParams, Link } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, useEffect } from "react";
import { useBreadcrumbStore } from "@/stores/useBreadcrumbStore";
import {
  ArrowLeft,
  MapPin,
  Calendar,
  DollarSign,
  CheckCircle2,
  Clock,
  Copy,
  Check,
  Link2,
  HeartPulse,
  HardHat,
  FolderOpen,
  Receipt,
  CalendarClock,
  Sparkles,
  ChevronRight,
} from "lucide-react";
import { clientPortalApi, projectUpdatesApi, projectsApi } from "@/lib/api";
import { formatCurrency, formatDate } from "@pillar/shared";
import type { LucideIcon } from "lucide-react";
import type { AxiosError } from "axios";
import { toast } from "sonner";
import { ScopeCreepCard } from "../components/ScopeCreepCard";
import { ProjectForecastCard } from "../components/ProjectForecastCard";
import { CashFlowProjectionCard } from "../components/CashFlowProjectionCard";
import { RiskRadarCard } from "../components/RiskRadarCard";
import { TaskVelocityCard } from "../components/TaskVelocityCard";

interface TaskItem {
  id: string;
  title: string;
  status: string;
  priority?: string;
  dueDate?: string;
  assignee?: { name: string };
}

interface UpdateItem {
  id: string;
  title: string;
  body?: string;
  audience?: string;
  createdAt: string;
  author?: { name: string };
}

interface ClientPortalResponse {
  accessToken: string;
  portalUrl: string;
}

const TASK_STATUS_COLORS: Record<string, string> = {
  completed: "bg-[#4A9079]",
  in_progress: "bg-[#A68B5B]",
  todo: "bg-[#3A3A3A]",
};

export function ProjectDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [showUpdateForm, setShowUpdateForm] = useState(false);
  const [portalLink, setPortalLink] = useState<string | null>(null);
  const [portalLinkCopied, setPortalLinkCopied] = useState(false);
  const queryClient = useQueryClient();

  const { data, isLoading, error } = useQuery({
    queryKey: ["project", id],
    queryFn: () => projectsApi.get(id!),
    enabled: !!id,
  });

  const setEntityName = useBreadcrumbStore((state) => state.setEntityName);

  useEffect(() => {
    if (data?.data?.data?.name && id) {
      setEntityName(id, data.data.data.name);
    }
  }, [data, id, setEntityName]);

  const healthQuery = useQuery({
    queryKey: ["project-health", id],
    queryFn: () => projectsApi.getHealth(id!),
    enabled: !!id,
  });

  const updatesQuery = useQuery({
    queryKey: ["project-updates", id],
    queryFn: () => projectUpdatesApi.list(id!),
    enabled: !!id,
  });

  const createUpdateMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      projectUpdatesApi.create(id!, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["project-updates", id] });
      toast.success("Project update posted", {
        description: "Your team has been notified.",
      });
      setShowUpdateForm(false);
    },
    onError: (error: AxiosError<{ message?: string }>) => {
      toast.error("Failed to post update", {
        description: error?.response?.data?.message || "Please try again.",
      });
    },
  });

  const enablePortalMutation = useMutation({
    mutationFn: async (): Promise<ClientPortalResponse> => {
      const response = await clientPortalApi.enable(id!);
      return response.data.data;
    },
    onSuccess: (response: ClientPortalResponse) => {
      queryClient.invalidateQueries({ queryKey: ["project", id] });
      setPortalLink(response.portalUrl);
      setPortalLinkCopied(false);
      toast.success("Client portal enabled", {
        description: "A secure link has been generated.",
      });
    },
    onError: (error: AxiosError<{ message?: string }>) => {
      toast.error("Failed to enable portal", {
        description: error?.response?.data?.message || "Please try again.",
      });
    },
  });

  const regeneratePortalMutation = useMutation({
    mutationFn: async (): Promise<ClientPortalResponse> => {
      const response = await clientPortalApi.regenerate(id!);
      return response.data.data;
    },
    onSuccess: (response: ClientPortalResponse) => {
      queryClient.invalidateQueries({ queryKey: ["project", id] });
      setPortalLink(response.portalUrl);
      setPortalLinkCopied(false);
    },
  });

  const disablePortalMutation = useMutation({
    mutationFn: () => clientPortalApi.disable(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["project", id] });
      setPortalLink(null);
      setPortalLinkCopied(false);
    },
  });

  const project = data?.data?.data;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-[#A68B5B] border-t-transparent" />
      </div>
    );
  }

  if (error || !project) {
    return (
      <div className="max-w-7xl mx-auto">
        <Link
          to="/projects"
          className="inline-flex items-center gap-2 text-[#4A5568] hover:text-[#A68B5B] mb-4 text-sm transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Projects
        </Link>
        <div className="text-center py-16 bg-[#0A0A0A] border border-[#1A1A1A] rounded relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#A68B5B]/30 to-transparent" />
          <h3 className="text-white font-medium">Project not found</h3>
        </div>
      </div>
    );
  }

  const tasksCompleted =
    project.tasks?.filter((t: TaskItem) => t.status === "completed").length ||
    0;
  const tasksTotal = project.tasks?.length || 0;
  const progress =
    tasksTotal > 0 ? Math.round((tasksCompleted / tasksTotal) * 100) : 0;

  const STATUS_STYLES: Record<string, { badge: string; border: string }> = {
    planning: {
      badge: "bg-[#718096]/10 text-[#718096] border border-[#718096]/20",
      border: "border-t-[#718096]",
    },
    active: {
      badge: "bg-[#A68B5B]/10 text-[#A68B5B] border border-[#A68B5B]/20",
      border: "border-t-[#A68B5B]",
    },
    on_hold: {
      badge: "bg-[#9E534F]/10 text-[#D4796E] border border-[#9E534F]/20",
      border: "border-t-[#9E534F]",
    },
    completed: {
      badge: "bg-[#4A9079]/10 text-[#4A9079] border border-[#4A9079]/20",
      border: "border-t-[#4A9079]",
    },
    cancelled: {
      badge: "bg-[#9E534F]/10 text-[#9E534F] border border-[#9E534F]/20",
      border: "border-t-[#9E534F]",
    },
  };

  const style = STATUS_STYLES[project.status] || STATUS_STYLES.planning;

  const copyPortalLink = async () => {
    if (!portalLink) return;

    try {
      await navigator.clipboard.writeText(portalLink);
      setPortalLinkCopied(true);
    } catch {
      setPortalLinkCopied(false);
    }
  };

  const navigationSections = [
    {
      title: "Field & Safety",
      icon: HardHat,
      links: [
        { to: `/projects/${id}/reports`, label: "Daily Reports" },
        { to: `/projects/${id}/inspections`, label: "Inspections" },
        { to: `/projects/${id}/punch-list`, label: "Punch List" },
        { to: `/projects/${id}/safety-incidents`, label: "Safety Alerts" },
        { to: `/projects/${id}/meetings`, label: "Meetings Logs" },
        { to: `/projects/${id}/utility-locates`, label: "811 Utility Locates" },
      ],
    },
    {
      title: "Finance & Labor",
      icon: Receipt,
      links: [
        { to: `/projects/${id}/budget`, label: "Budget Analytics" },
        { to: `/projects/${id}/change-orders`, label: "Change Orders" },
        { to: `/projects/${id}/purchase-orders`, label: "Purchase Orders" },
        { to: `/projects/${id}/lien-waivers`, label: "Lien Waivers" },
        { to: `/projects/${id}/timecards`, label: "Worker Timecards" },
      ],
    },
    {
      title: "Logistics & Assets",
      icon: CalendarClock,
      links: [
        { to: `/projects/${id}/timeline`, label: "Project Timeline" },
        { to: `/projects/${id}/site-logistics`, label: "Site Logistics" },
        { to: `/projects/${id}/resource-calendar`, label: "Resource Calendar" },
        { to: `/projects/${id}/tool-crib`, label: "Tool Crib Inventory" },
        { to: `/projects/${id}/waste-management`, label: "Waste Management" },
        { to: `/projects/${id}/fuel-mileage`, label: "Fuel & Mileage" },
        { to: `/projects/${id}/inventory`, label: "Material Inventory" },
      ],
    },
    {
      title: "Documents & BIM",
      icon: FolderOpen,
      links: [
        { to: `/projects/${id}/directory`, label: "Project Directory" },
        { to: `/projects/${id}/document-versions`, label: "Document Versions" },
        { to: `/projects/${id}/submittals`, label: "Submittals Registry" },
        { to: `/projects/${id}/bim`, label: "BIM 3D Model Viewer" },
      ],
    },
  ];

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <Link
        to="/projects"
        className="inline-flex items-center gap-2 text-[#4A5568] hover:text-white mb-2 text-xs font-bold tracking-wider uppercase transition-colors"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Projects
      </Link>

      {/* Header Panel */}
      <div
        className={`bg-[#0A0A0A] border border-[#1A1A1A] border-t-2 ${style.border} p-6 relative overflow-hidden rounded`}
      >
        <div className="absolute inset-0 bg-gradient-to-br from-white/[0.003] to-transparent pointer-events-none" />
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div>
            <p className="text-xs tracking-[0.2em] text-[#A68B5B] uppercase mb-2 font-bold">
              Project Ledger
            </p>
            <h1 className="text-2xl font-semibold text-white tracking-tight mb-2">
              {project.name}
            </h1>
            <p className="text-sm text-[#4A5568] max-w-2xl">
              {project.description || "No description provided."}
            </p>
            {project.address && (
              <div className="flex items-center gap-2 mt-4 text-xs text-[#555]">
                <MapPin className="h-3.5 w-3.5 text-[#3A3A3A] shrink-0" />
                <span>
                  {project.address}, {project.city}
                </span>
              </div>
            )}
          </div>
          <span
            className={`px-2.5 py-0.5 text-[10px] font-bold tracking-wider uppercase self-start ${style.badge}`}
          >
            {project.status.replace("_", " ")}
          </span>
        </div>

        {/* Progress bar */}
        <div className="mt-6 pt-6 border-t border-[#1A1A1A]/60">
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="text-[10px] tracking-widest text-[#4A5568] uppercase font-bold">
              Overall Job Completion
            </span>
            <span className="text-xs text-[#A68B5B] font-semibold">
              {progress}%
            </span>
          </div>
          <div className="h-1 bg-[#151515] overflow-hidden rounded-full">
            <div
              className="h-full bg-gradient-to-r from-[#8A7048] to-[#A68B5B] transition-all duration-500 rounded-full"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      </div>

      {/* Project Navigation Control Hub */}
      <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded p-6 relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#A68B5B]/30 to-transparent" />
        <div className="flex items-center gap-2 mb-6 border-b border-[#1A1A1A] pb-4">
          <Sparkles className="h-4 w-4 text-[#A68B5B]" />
          <h2 className="text-xs font-bold tracking-widest text-white uppercase">
            Project Control Hub
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
          {navigationSections.map((sec) => {
            const SecIcon = sec.icon;
            return (
              <div key={sec.title} className="space-y-4">
                <div className="flex items-center gap-2.5 pb-2 border-b border-[#1A1A1A]/80">
                  <div className="w-7 h-7 bg-[#111] border border-[#1A1A1A] flex items-center justify-center rounded">
                    <SecIcon
                      className="h-3.5 w-3.5 text-[#A68B5B] shrink-0"
                      strokeWidth={1.5}
                    />
                  </div>
                  <h3 className="text-xs font-bold text-zinc-300 tracking-wider uppercase truncate">
                    {sec.title}
                  </h3>
                </div>
                <ul className="space-y-1">
                  {sec.links.map((link) => (
                    <li key={link.to}>
                      <Link
                        to={link.to}
                        className="group/link flex items-center justify-between text-xs text-[#718096] hover:text-white transition-colors py-1.5 px-2 hover:bg-[#111111]/[0.01] rounded"
                      >
                        <span className="truncate group-hover/link:text-[#A68B5B] transition-colors">
                          {link.label}
                        </span>
                        <ChevronRight className="h-3 w-3 text-[#3A3A3A] group-hover/link:text-[#A68B5B] transition-all transform translate-x-0 group-hover/link:translate-x-0.5" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <StatCard
          icon={HeartPulse}
          label="Health Score"
          value={
            healthQuery.isLoading
              ? "..."
              : healthQuery.data?.data?.data?.score
                ? `${healthQuery.data.data.data.score}/100`
                : "N/A"
          }
        />
        <StatCard
          icon={DollarSign}
          label="Total Budget"
          value={formatCurrency(
            Number(project.budget) || 0,
            project.currency || "USD",
          )}
        />
        <StatCard
          icon={Calendar}
          label="Start Date"
          value={project.startDate ? formatDate(project.startDate) : "Not set"}
        />
        <StatCard
          icon={Clock}
          label="Est. Completion"
          value={
            project.estimatedEnd ? formatDate(project.estimatedEnd) : "Not set"
          }
        />
        <StatCard
          icon={CheckCircle2}
          label="Job Tasks"
          value={`${tasksCompleted}/${tasksTotal}`}
        />
      </div>

      {/* Visual Analytics */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <ProjectForecastCard projectId={id!} />
        <ScopeCreepCard projectId={id!} />
        <CashFlowProjectionCard projectId={id!} />
        <RiskRadarCard projectId={id!} />
        <TaskVelocityCard projectId={id!} />
      </div>

      {/* Tasks Grid */}
      <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded overflow-hidden">
        <div className="p-6 border-b border-[#1A1A1A] flex items-center justify-between">
          <h2 className="text-xs font-bold tracking-widest text-white uppercase">
            Critical Action Tasks
          </h2>
          <span className="text-[10px] text-[#4A5568] bg-[#111] px-2 py-0.5 border border-[#1A1A1A] rounded-sm font-semibold font-mono">
            {tasksTotal} Total
          </span>
        </div>
        {tasksTotal === 0 ? (
          <div className="p-12 text-center text-[#4A5568] text-xs uppercase tracking-wider">
            No milestones or tasks registerd
          </div>
        ) : (
          <div className="divide-y divide-[#1A1A1A]">
            {project.tasks?.map((task: TaskItem) => (
              <div
                key={task.id}
                className="p-4 flex items-center justify-between hover:bg-[#111111]/[0.005] transition-colors"
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`h-1.5 w-1.5 rounded-full ${TASK_STATUS_COLORS[task.status] || TASK_STATUS_COLORS.todo}`}
                  />
                  <span
                    className={
                      task.status === "completed"
                        ? "line-through text-[#3A3A3A] text-xs font-medium"
                        : "text-zinc-300 text-xs font-medium"
                    }
                  >
                    {task.title}
                  </span>
                </div>
                <span className="text-[10px] text-[#4A5568] tracking-wider uppercase font-bold">
                  {task.priority || "Normal"}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Client Access */}
      <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded overflow-hidden">
        <div className="p-6 border-b border-[#1A1A1A] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xs font-bold tracking-widest text-white uppercase">
              Client Access Portal
            </h2>
            <p className="text-xs text-[#4A5568] mt-1">
              Issue a secure, read-only dashboard overview link for stakeholders
            </p>
          </div>
          <div className="flex items-center gap-3 self-start sm:self-auto">
            {project.clientAccessEnabled ? (
              <>
                <button
                  onClick={() => regeneratePortalMutation.mutate()}
                  disabled={regeneratePortalMutation.isPending}
                  className="px-4 py-2 text-[10px] font-bold tracking-wider uppercase border border-[#1D1D1D] bg-[#111] text-[#A68B5B] hover:border-[#A68B5B]/40 transition-colors disabled:opacity-50 rounded"
                >
                  {regeneratePortalMutation.isPending
                    ? "Regenerating..."
                    : "Regenerate"}
                </button>
                <button
                  onClick={() => disablePortalMutation.mutate()}
                  disabled={disablePortalMutation.isPending}
                  className="px-4 py-2 text-[10px] font-bold tracking-wider uppercase border border-[#1D1D1D] bg-[#111] text-[#D4796E] hover:border-[#9E534F] transition-colors disabled:opacity-50 rounded"
                >
                  {disablePortalMutation.isPending ? "Disabling..." : "Disable"}
                </button>
              </>
            ) : (
              <button
                onClick={() => enablePortalMutation.mutate()}
                disabled={enablePortalMutation.isPending}
                className="px-4 py-2 text-[10px] font-bold tracking-wider uppercase border border-[#A68B5B] text-[#A68B5B] hover:bg-[#A68B5B] hover:text-[#0A0A0A] transition-all duration-300 disabled:opacity-50 rounded"
              >
                {enablePortalMutation.isPending
                  ? "Enabling..."
                  : "Enable Client Access"}
              </button>
            )}
          </div>
        </div>
        <div className="p-6">
          {portalLink ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-zinc-300">
                    Share token is active
                  </p>
                  <p className="text-xs text-[#4A5568] mt-1">
                    Send the dynamic URL to the client. This will expire
                    automatically.
                  </p>
                </div>
                <button
                  onClick={copyPortalLink}
                  className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#A68B5B]/30 text-[#A68B5B] text-xs font-semibold uppercase tracking-wider hover:bg-[#A68B5B]/5 transition-colors rounded"
                >
                  {portalLinkCopied ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy Link</span>
                    </>
                  )}
                </button>
              </div>
              <div className="flex items-center gap-2 border border-[#1A1A1A] bg-[#111111]/30 px-3 py-2 text-xs text-[#E1E1E1] rounded">
                <Link2 className="h-3.5 w-3.5 text-[#A68B5B]" />
                <span className="truncate">{portalLink}</span>
              </div>
            </div>
          ) : project.clientAccessEnabled ? (
            <p className="text-xs text-[#4A5568] tracking-wide uppercase font-medium">
              Client access is active. Click Regenerate to access the secure
              link.
            </p>
          ) : (
            <p className="text-xs text-[#4A5568] tracking-wide uppercase font-medium">
              Portal access is currently locked.
            </p>
          )}
        </div>
      </div>

      {/* Project Updates */}
      <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded">
        <div className="p-6 border-b border-[#1A1A1A] flex items-center justify-between">
          <div>
            <h2 className="text-xs font-bold tracking-widest text-white uppercase">
              Project Updates
            </h2>
            <p className="text-xs text-[#4A5568] mt-1">
              Publish status reports for internal labor and tenant portals
            </p>
          </div>
          <button
            onClick={() => setShowUpdateForm((prev) => !prev)}
            className="px-4 py-2 text-[10px] font-bold tracking-wider uppercase border border-[#1A1A1A] text-[#718096] hover:text-white hover:border-[#2A2A2A] transition-all duration-300 rounded"
          >
            {showUpdateForm ? "Cancel" : "Add Update"}
          </button>
        </div>

        {showUpdateForm && (
          <div className="p-6 border-b border-[#1A1A1A] bg-[#111111]/20">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const formData = new FormData(event.currentTarget);
                createUpdateMutation.mutate({
                  title: formData.get("title"),
                  body: formData.get("body"),
                  audience: formData.get("audience"),
                });
              }}
              className="space-y-4"
            >
              {createUpdateMutation.isError && (
                <div className="p-3 bg-[#9E534F]/10 border border-[#9E534F]/30 text-xs text-[#D4796E] rounded">
                  {(
                    createUpdateMutation.error as AxiosError<{
                      error?: { message?: string };
                    }>
                  )?.response?.data?.error?.message ||
                    "Failed to publish updates"}
                </div>
              )}
              <div>
                <label className="block text-[10px] font-bold text-[#E1E1E1] tracking-widest uppercase mb-2">
                  Update Title
                </label>
                <input
                  name="title"
                  required
                  placeholder="e.g. Rough-in Inspection Complete"
                  className="w-full px-4 py-2.5 bg-[#111] border border-[#1A1A1A] focus:border-[#A68B5B] focus:ring-1 focus:ring-[#A68B5B]/20 text-white text-sm placeholder:text-[#4A5568] focus:outline-none transition-colors rounded"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#E1E1E1] tracking-widest uppercase mb-2">
                  Scope Progress & Narrative
                </label>
                <textarea
                  name="body"
                  required
                  rows={4}
                  placeholder="Detail completed milestones, weather impacts, safety counts, and scheduled scopes..."
                  className="w-full px-4 py-2.5 bg-[#111] border border-[#1A1A1A] focus:border-[#A68B5B] focus:ring-1 focus:ring-[#A68B5B]/20 text-white text-sm placeholder:text-[#4A5568] focus:outline-none transition-colors resize-none rounded"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#E1E1E1] tracking-widest uppercase mb-2">
                  Target Audience
                </label>
                <select
                  name="audience"
                  className="w-full px-4 py-2.5 bg-[#111] border border-[#1A1A1A] focus:border-[#A68B5B] text-white text-sm focus:outline-none transition-colors rounded"
                  defaultValue="internal"
                >
                  <option value="internal">Internal Project Team</option>
                  <option value="client">Client & Stakeholders Portal</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={createUpdateMutation.isPending}
                className="px-5 py-3 bg-[#A68B5B] text-[#0A0A0A] text-xs font-bold uppercase tracking-wider hover:bg-[#8A7048] disabled:opacity-50 transition-all duration-300 rounded"
              >
                {createUpdateMutation.isPending
                  ? "Publishing..."
                  : "Publish Update"}
              </button>
            </form>
          </div>
        )}

        <div className="divide-y divide-[#1A1A1A]">
          {updatesQuery.isLoading ? (
            <div className="p-6 text-[#4A5568] text-xs uppercase tracking-wider">
              Loading update logs...
            </div>
          ) : updatesQuery.data?.data?.data?.length ? (
            updatesQuery.data.data.data.map((update: UpdateItem) => (
              <div
                key={update.id}
                className="p-6 hover:bg-[#111111]/[0.002] transition-colors"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-semibold text-white text-sm tracking-tight">
                      {update.title}
                    </h3>
                    <p className="text-xs text-[#4A5568] mt-1 font-medium">
                      {update.author?.name || "Unknown"} ·{" "}
                      {new Date(update.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <span
                    className={`text-[9px] px-2 py-0.5 tracking-wider font-bold uppercase rounded-sm border ${
                      update.audience === "client"
                        ? "bg-[#4A9079]/10 text-[#4A9079] border-[#4A9079]/20"
                        : "bg-[#718096]/10 text-[#718096] border-[#718096]/20"
                    }`}
                  >
                    {update.audience === "client" ? "Client" : "Internal"}
                  </span>
                </div>
                <p className="text-xs text-zinc-400 mt-3 whitespace-pre-line leading-relaxed">
                  {update.body}
                </p>
              </div>
            ))
          ) : (
            <div className="p-6 text-[#4A5568] text-xs uppercase tracking-wider">
              No recent updates posted.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
}) {
  return (
    <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-5 hover:border-[#A68B5B]/30 hover:bg-[#111111]/40 hover:-translate-y-0.5 transition-all duration-300 rounded relative overflow-hidden group">
      <div className="absolute inset-0 bg-gradient-to-br from-white/[0.005] to-transparent pointer-events-none" />
      <div className="flex items-center gap-3 relative z-10">
        <div className="w-10 h-10 border border-[#1A1A1A] bg-[#111] group-hover:border-[#A68B5B]/30 group-hover:bg-[#A68B5B]/5 flex items-center justify-center text-[#4A5568] group-hover:text-[#A68B5B] transition-all duration-300 rounded">
          <Icon className="h-5 w-5" strokeWidth={1.5} />
        </div>
        <div>
          <p className="text-[10px] font-bold tracking-widest text-[#4A5568] group-hover:text-zinc-500 uppercase transition-colors">
            {label}
          </p>
          <p className="text-sm font-semibold text-white tracking-tight mt-0.5 truncate">
            {value}
          </p>
        </div>
      </div>
    </div>
  );
}
