import { Link } from "react-router-dom";
import {
  Plus,
  Search,
  Filter,
  ArrowUpRight,
  FolderKanban,
  Users,
  MapPin,
  Tag,
  X,
  LayoutGrid,
  Map as MapIcon,
  Upload,
} from "lucide-react";
import { CardGridSkeleton } from "@/components/ui/CardSkeleton";
import { ProjectMapView } from "@/features/projects/components/ProjectMapView";
import { CsvImportModal } from "@/components/ui/CsvImportModal";
import { projectsApi } from "@/lib/api/projects.api";
import { useQueryClient } from "@tanstack/react-query";
import { useState, useCallback } from "react";
import type { CreateProjectInput } from "@pillar/shared";
import { useAccessibleDialog } from "@/lib/a11y/useAccessibleDialog";

/** Strip empty-string values so optional fields don't fail Zod validation */
function sanitizeFormData(raw: Record<string, unknown>): CreateProjectInput {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (value !== "" && value !== null && value !== undefined) {
      // eslint-disable-next-line security/detect-object-injection
      clean[key] = value;
    }
  }
  return clean as unknown as CreateProjectInput;
}

interface ProjectItem {
  id: string;
  name: string;
  status: string;
  description?: string;
  location?: string;
  city?: string;
  projectType?: string;
  startDate?: string;
  endDate?: string;
  budget?: number;
  currency?: string;
  progress?: number;
  latitude?: number;
  longitude?: number;
  _count?: { tasks: number; members: number };
}

const STATUS_STYLES = new Map<string, { badge: string; border: string }>([
  [
    "planning",
    {
      badge: "bg-[#718096]/10 text-[#718096] border border-[#718096]/20",
      border: "border-t-[#718096]",
    },
  ],
  [
    "active",
    {
      badge: "bg-[#A68B5B]/10 text-[#A68B5B] border border-[#A68B5B]/20",
      border: "border-t-[#A68B5B]",
    },
  ],
  [
    "on_hold",
    {
      badge: "bg-[#9E534F]/10 text-[#D4796E] border border-[#9E534F]/20",
      border: "border-t-[#9E534F]",
    },
  ],
  [
    "completed",
    {
      badge: "bg-[#4A9079]/10 text-[#4A9079] border border-[#4A9079]/20",
      border: "border-t-[#4A9079]",
    },
  ],
  [
    "cancelled",
    {
      badge: "bg-[#9E534F]/10 text-[#9E534F] border border-[#9E534F]/20",
      border: "border-t-[#9E534F]",
    },
  ],
  [
    "archived",
    {
      badge: "bg-zinc-800/40 text-zinc-400 border border-zinc-700/30",
      border: "border-t-zinc-600",
    },
  ],
]);

function getStatusStyles(status: string) {
  return STATUS_STYLES.get(status) || STATUS_STYLES.get("planning")!;
}

import { useProjectsList } from "@/features/projects/hooks/useProjects";

export function ProjectsPage() {
  const {
    projects,
    isLoading,
    search,
    setSearch,
    viewMode,
    setViewMode,
    showCreate,
    setShowCreate,
    createMutation,
  } = useProjectsList();

  const [showImport, setShowImport] = useState(false);
  const queryClient = useQueryClient();

  const closeCreateModal = useCallback(() => {
    setShowCreate(false);
  }, [setShowCreate]);

  const createModalRef = useAccessibleDialog({
    isOpen: showCreate,
    onClose: closeCreateModal,
  });

  const handleImport = async (data: CreateProjectInput[]) => {
    await projectsApi.bulkCreate(data);
    await queryClient.invalidateQueries({ queryKey: ["projects"] });
  };

  return (
    <div className="max-w-7xl mx-auto space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6 pb-6 border-b border-[#1A1A1A]">
        <div>
          <p className="text-xs tracking-[0.2em] text-[#A68B5B] uppercase mb-2 font-bold">
            Portfolio
          </p>
          <h1 className="text-3xl font-semibold text-white tracking-tight">
            Projects
          </h1>
          <p className="text-sm text-[#94A3B8] mt-0.5">
            Synchronize BIM sheets, budgets, and labor metrics across your
            workspaces
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setShowImport(true)}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 bg-[#111] border border-[#1A1A1A] text-white text-xs font-semibold tracking-[0.1em] uppercase hover:bg-[#1A1A1A] transition-all duration-300 rounded"
          >
            <Upload className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            Import CSV
          </button>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 bg-[#A68B5B] text-[#0A0A0A] text-xs font-semibold tracking-[0.1em] uppercase hover:bg-[#8A7048] transition-all duration-300 rounded"
          >
            <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            New Project
          </button>
        </div>
      </div>

      {/* Search & Filter */}
      <div className="flex gap-4">
        <div className="flex-1 relative">
          <Search
            className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-[#94A3B8]"
            aria-hidden="true"
          />
          <input
            type="text"
            aria-label="Search projects"
            placeholder="Search projects by name, location, type..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-11 pr-4 py-3 bg-[#0A0A0A] border border-[#1A1A1A] text-white text-sm placeholder:text-[#94A3B8] focus:outline-none focus:border-[#A68B5B]/50 transition-all duration-300 rounded"
          />
        </div>

        <CsvImportModal
          isOpen={showImport}
          onClose={() => setShowImport(false)}
          title="Import Projects"
          fields={[
            { key: "name", label: "Project Name", required: true },
            { key: "description", label: "Description" },
            {
              key: "projectType",
              label: "Type (e.g. commercial, residential)",
            },
            { key: "status", label: "Status (e.g. active, planning)" },
            { key: "address", label: "Address" },
            { key: "budget", label: "Budget" },
          ]}
          onImport={handleImport}
        />

        <div className="flex items-center gap-2 bg-[#0A0A0A] border border-[#1A1A1A] rounded p-1">
          <button
            type="button"
            aria-label="Grid view"
            aria-pressed={viewMode === "grid"}
            onClick={() => setViewMode("grid")}
            className={`p-2 rounded flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A68B5B] ${viewMode === "grid" ? "bg-[#1A1A1A] text-white" : "text-[#94A3B8] hover:text-white"}`}
          >
            <LayoutGrid className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Map view"
            aria-pressed={viewMode === "map"}
            onClick={() => setViewMode("map")}
            className={`p-2 rounded flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A68B5B] ${viewMode === "map" ? "bg-[#1A1A1A] text-white" : "text-[#94A3B8] hover:text-white"}`}
          >
            <MapIcon className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          className="flex items-center gap-2 px-4 py-3 border border-[#1A1A1A] bg-[#0A0A0A] text-[#94A3B8] text-sm hover:text-white hover:border-[#2A2A2A] hover:bg-[#111111]/[0.01] transition-all duration-300 rounded"
        >
          <Filter className="h-4 w-4" aria-hidden="true" />
          <span>Filters</span>
        </button>
      </div>

      {/* Projects Grid */}
      {isLoading ? (
        <CardGridSkeleton count={6} />
      ) : projects.length === 0 ? (
        <div className="text-center py-20 bg-[#0A0A0A] border border-[#1A1A1A] rounded relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#A68B5B]/10 to-transparent" />
          <FolderKanban
            className="h-12 w-12 text-[#94A3B8] mx-auto mb-4"
            strokeWidth={1}
            aria-hidden="true"
          />
          <h3 className="text-white font-semibold mb-2">No projects found</h3>
          <p className="text-[#94A3B8] text-sm max-w-sm mx-auto mb-6">
            There are currently no active projects matching your query.
          </p>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex px-4 py-2 border border-[#A68B5B] text-[#A68B5B] text-xs font-semibold uppercase tracking-wider hover:bg-[#A68B5B] hover:text-[#0A0A0A] transition-colors"
          >
            Create first project
          </button>
        </div>
      ) : viewMode === "map" ? (
        <ProjectMapView projects={projects} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {projects.map((project: ProjectItem) => {
            const style = getStatusStyles(project.status);
            return (
              <Link
                key={project.id}
                to={`/projects/${project.id}`}
                className={`group bg-[#0A0A0A] border border-[#1A1A1A] border-t-2 ${style.border} p-6 hover:border-[#A68B5B]/30 hover:bg-[#111111]/40 hover:-translate-y-0.5 transition-all duration-300 flex flex-col justify-between rounded relative overflow-hidden`}
              >
                {/* Visual Glow */}
                <div className="absolute inset-0 bg-gradient-to-br from-white/[0.005] to-transparent pointer-events-none" />

                <div>
                  <div className="flex items-start justify-between mb-4">
                    <span
                      className={`px-2.5 py-0.5 text-[10px] font-bold tracking-wider uppercase ${style.badge}`}
                    >
                      {project.status.replace("_", " ")}
                    </span>
                    <ArrowUpRight className="w-4 h-4 text-[#3A3A3A] group-hover:text-[#A68B5B] transition-colors duration-300" />
                  </div>

                  <h3 className="text-lg font-semibold text-white mb-2 group-hover:text-[#A68B5B] transition-colors duration-300 tracking-tight">
                    {project.name}
                  </h3>

                  <p className="text-sm text-[#555] group-hover:text-zinc-400 transition-colors line-clamp-2 mb-6">
                    {project.description || "No description provided."}
                  </p>
                </div>

                <div className="space-y-4">
                  {/* Progress Bar (Defaults to 0 if not provided but we display it if present) */}
                  {project.progress !== undefined && (
                    <div>
                      <div className="flex justify-between text-[10px] text-[#4A5568] font-bold uppercase tracking-wider mb-1">
                        <span>Progress</span>
                        <span className="font-mono text-zinc-300">
                          {project.progress}%
                        </span>
                      </div>
                      <div className="w-full h-1 bg-[#1A1A1A] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-[#8A7048] to-[#A68B5B] rounded-full transition-all duration-500"
                          style={{ width: `${project.progress}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Footer metadata */}
                  <div className="pt-4 border-t border-[#1A1A1A]/60 flex items-center justify-between text-xs text-[#4A5568]">
                    <div className="flex items-center gap-1.5 truncate pr-2">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-[#3A3A3A]" />
                      <span className="truncate">
                        {project.city || "Unspecified"}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Tag className="h-3.5 w-3.5 text-[#3A3A3A]" />
                      <span className="tracking-wide uppercase text-[10px] font-bold text-zinc-500">
                        {project.projectType || "General"}
                      </span>
                    </div>
                  </div>

                  {/* Task & Member Counts */}
                  {project._count && (
                    <div className="flex items-center gap-4 text-[10px] font-semibold text-[#4A5568] uppercase tracking-wider bg-[#111111]/30 p-2 border border-[#1A1A1A]/40 rounded-sm">
                      <span className="flex items-center gap-1.5">
                        <FolderKanban className="h-3.5 w-3.5 text-[#3A3A3A]" />
                        <span className="text-zinc-400">
                          {project._count.tasks} Tasks
                        </span>
                      </span>
                      <span className="flex items-center gap-1.5">
                        <Users className="h-3.5 w-3.5 text-[#3A3A3A]" />
                        <span className="text-zinc-400">
                          {project._count.members} Members
                        </span>
                      </span>
                    </div>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {/* Create Modal */}
      {showCreate && (
        <div
          ref={createModalRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-project-modal-title"
          tabIndex={-1}
          className="fixed inset-0 bg-black/85 backdrop-blur-md flex items-center justify-center z-50 p-4 animate-in fade-in duration-300 focus:outline-none"
        >
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] w-full max-w-md p-8 shadow-2xl relative overflow-hidden rounded">
            {/* Top gold bar gradient */}
            <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#A68B5B]/40 to-transparent" />

            <button
              type="button"
              aria-label="Close create project modal"
              onClick={closeCreateModal}
              className="absolute top-4 right-4 text-[#94A3B8] hover:text-white transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A68B5B]"
            >
              <X className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
            </button>

            <h2
              id="create-project-modal-title"
              className="text-xl font-semibold text-white tracking-tight mb-1"
            >
              Create Project
            </h2>
            <p className="text-xs text-[#94A3B8] mb-6">
              Establish a new building project within your active tenant ledger
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const formData = new FormData(e.currentTarget);
                createMutation.mutate(
                  sanitizeFormData({
                    name: formData.get("name"),
                    description: formData.get("description"),
                    projectType: formData.get("projectType"),
                    currency: formData.get("currency") || "USD",
                  }),
                );
              }}
            >
              {createMutation.isError && (
                <div className="mb-6 p-4 bg-[#9E534F]/10 border border-[#9E534F]/30 text-xs text-[#D4796E] rounded">
                  {(
                    createMutation.error as {
                      response?: { data?: { error?: { message?: string } } };
                    }
                  )?.response?.data?.error?.message ||
                    "Failed to register project details"}
                </div>
              )}
              <div className="space-y-5">
                <div>
                  <label className="block text-[10px] font-bold text-[#E1E1E1] tracking-widest uppercase mb-2">
                    Project Name
                  </label>
                  <input
                    name="name"
                    data-autofocus
                    required
                    placeholder="e.g. Meridian Tower Phase II"
                    className="w-full px-4 py-3 bg-[#111] border border-[#1A1A1A] focus:border-[#A68B5B] focus:ring-1 focus:ring-[#A68B5B]/20 text-white text-sm placeholder:text-[#94A3B8] focus:outline-none transition-all duration-300 rounded"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#E1E1E1] tracking-widest uppercase mb-2">
                    Scope Description
                  </label>
                  <textarea
                    name="description"
                    rows={3}
                    placeholder="Describe construction scopes, budgets, and milestones..."
                    className="w-full px-4 py-3 bg-[#111] border border-[#1A1A1A] focus:border-[#A68B5B] focus:ring-1 focus:ring-[#A68B5B]/20 text-white text-sm placeholder:text-[#94A3B8] focus:outline-none transition-all duration-300 rounded resize-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-bold text-[#E1E1E1] tracking-widest uppercase mb-2">
                      Sector Type
                    </label>
                    <select
                      name="projectType"
                      className="w-full px-4 py-3 bg-[#111] border border-[#1A1A1A] focus:border-[#A68B5B] text-white text-sm focus:outline-none transition-all duration-300 rounded"
                    >
                      <option value="">General</option>
                      <option value="residential">Residential</option>
                      <option value="commercial">Commercial</option>
                      <option value="renovation">Renovation</option>
                      <option value="land_development">Land Dev</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#E1E1E1] tracking-widest uppercase mb-2">
                      Currency
                    </label>
                    <select
                      name="currency"
                      defaultValue="USD"
                      className="w-full px-4 py-3 bg-[#111] border border-[#1A1A1A] focus:border-[#A68B5B] text-white text-sm focus:outline-none transition-all duration-300 rounded"
                    >
                      <option value="USD">USD ($)</option>
                      <option value="EUR">EUR (€)</option>
                      <option value="GBP">GBP (£)</option>
                      <option value="CAD">CAD ($)</option>
                      <option value="AUD">AUD ($)</option>
                      <option value="INR">INR (₹)</option>
                    </select>
                  </div>
                </div>
              </div>
              <div className="flex gap-3 mt-8">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="flex-1 py-3 border border-[#1A1A1A] text-[#718096] text-xs font-semibold uppercase tracking-wider hover:text-white hover:bg-[#111111]/[0.01] hover:border-[#2A2A2A] transition-all duration-300 rounded"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="flex-1 py-3 bg-[#A68B5B] text-[#0A0A0A] text-xs font-bold uppercase tracking-wider hover:bg-[#8A7048] disabled:opacity-50 transition-all duration-300 rounded"
                >
                  {createMutation.isPending ? "Submitting..." : "Initialize"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
