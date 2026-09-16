import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { ArrowLeft, Building, Plus, ChevronRight } from "lucide-react";
import { useTowers } from "@/features/properties/hooks/usePropertyHierarchy";
import { GenerateTowerModal } from "@/features/properties/components/GenerateTowerModal";
import { useProjectsList } from "@/features/projects/hooks/useProjects";
import type { Tower } from "@pillar/shared";

export function PropertyHierarchyPage() {
  const params = useParams<{ projectId?: string; id?: string }>();
  const { projects, isLoading: isLoadingProjects } = useProjectsList();
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");

  const activeProjectId =
    params.projectId ||
    params.id ||
    selectedProjectId ||
    (projects[0] as { id: string; name: string } | undefined)?.id ||
    "";

  const activeProject = (projects as Array<{ id: string; name: string }>).find(
    (p) => p.id === activeProjectId,
  );

  const { data: response, isLoading: isLoadingTowers } =
    useTowers(activeProjectId);
  const towers = response?.data?.data || [];
  const [isModalOpen, setIsModalOpen] = useState(false);

  if (isLoadingProjects || (activeProjectId && isLoadingTowers)) {
    return <div className="p-8 text-[#A3A3A3]">Loading towers...</div>;
  }

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link
            to={activeProjectId ? `/projects/${activeProjectId}` : "/projects"}
            className="p-2 hover:bg-[#1C1C1C] rounded-full transition-colors"
          >
            <ArrowLeft className="w-5 h-5 text-gray-400" />
          </Link>
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Link
                to="/projects"
                className="text-xs font-semibold tracking-[0.2em] text-[#A68B5B] uppercase hover:underline"
              >
                Projects
              </Link>
              {activeProject && (
                <>
                  <ChevronRight className="h-3 w-3 text-[#525252]" />
                  <Link
                    to={`/projects/${activeProjectId}`}
                    className="text-xs text-[#8A8A8A] hover:text-white truncate max-w-[200px]"
                  >
                    {activeProject.name}
                  </Link>
                </>
              )}
            </div>
            <h1 className="text-2xl font-bold text-gray-900">
              Property Hierarchy
            </h1>
            <p className="text-sm text-gray-500">
              Manage towers, floors, and units
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {!params.projectId && !params.id && projects.length > 1 && (
            <select
              value={activeProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="px-3 py-2 bg-[#141414] border border-[#2E2E2E] text-white text-xs rounded focus:outline-none focus:border-[#A68B5B]"
              aria-label="Select Project"
            >
              {(projects as Array<{ id: string; name: string }>).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}
          <button
            onClick={() => setIsModalOpen(true)}
            disabled={!activeProjectId}
            className="flex items-center gap-2 bg-[#A68B5B] hover:bg-[#8F7448] text-[#0A0A0A] font-semibold px-4 py-2 rounded-lg transition-colors disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            Generate Tower
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {towers.map((tower: Tower) => (
          <div
            key={tower.id}
            className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 flex flex-col"
          >
            <div className="flex items-center gap-3 mb-4">
              <div className="p-3 bg-indigo-50 rounded-lg text-indigo-600">
                <Building className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-semibold text-gray-900">{tower.name}</h3>
                <p className="text-sm text-gray-500">
                  {tower.type} • {tower.status}
                </p>
              </div>
            </div>

            <div className="mt-auto pt-4 border-t border-gray-100 flex justify-between items-center">
              <div className="text-sm">
                <span className="font-medium text-gray-900">
                  {tower.totalFloors}
                </span>
                <span className="text-gray-500 ml-1">Floors</span>
              </div>
              <button className="text-sm font-medium text-indigo-600 hover:text-indigo-700">
                Manage Floors
              </button>
            </div>
          </div>
        ))}
        {towers.length === 0 && (
          <div className="col-span-full py-12 text-center text-gray-500 bg-white rounded-xl border border-dashed border-gray-300">
            No towers added yet. Click "Generate Tower" to get started.
          </div>
        )}
      </div>

      <GenerateTowerModal
        projectId={activeProjectId}
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
      />
    </div>
  );
}
