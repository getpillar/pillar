import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Box,
  Upload,
  AlertTriangle,
  Layers,
  Settings,
  CheckCircle,
  Eye,
  ChevronRight,
} from "lucide-react";
import { bimApi } from "@/lib/api/bim.api";
import { bimKeys } from "@/lib/query-keys";
import { BimModel, BimClash } from "@pillar/shared";
import { useProjectsList } from "@/features/projects/hooks/useProjects";

type BimModelWithRelations = BimModel & { clashes?: BimClash[] };

export const BimViewerPage = () => {
  const params = useParams<{ id?: string; projectId?: string }>();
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

  // Fetch models for the project
  const { data: models = [], isLoading: isLoadingModels } = useQuery({
    queryKey: bimKeys.model(activeProjectId),
    queryFn: () => bimApi.getBimModels(activeProjectId),
    enabled: !!activeProjectId,
  });

  const [activeModel, setActiveModel] = useState<string | null>(null);

  if (isLoadingProjects || (activeProjectId && isLoadingModels)) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-[500px]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#A68B5B]"></div>
      </div>
    );
  }

  const selectedModel = (models.find((m: BimModel) => m.id === activeModel) ||
    models[0]) as BimModelWithRelations;

  return (
    <div className="flex-1 flex flex-col h-full bg-[#0F0F0F]">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between px-8 py-6 border-b border-[#1A1A1A] gap-4">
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
          <h1 className="text-2xl font-light text-white tracking-wide">
            BIM <span className="font-semibold text-[#A68B5B]">Viewer</span>
          </h1>
          <p className="text-sm text-[#4A5568] mt-1">
            3D Model Visualization & Clash Detection
          </p>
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
          <button className="flex items-center gap-2 px-4 py-2 bg-[#1A1A1A] hover:bg-[#2A2A2A] text-white text-sm transition-colors">
            <Upload className="h-4 w-4" />
            Upload IFC Model
          </button>
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* Left Sidebar - Models List */}
        <div className="w-64 border-r border-[#1A1A1A] bg-[#0F0F0F] flex flex-col">
          <div className="p-4 border-b border-[#1A1A1A]">
            <h3 className="text-xs font-semibold text-[#4A5568] uppercase tracking-wider mb-3">
              Models
            </h3>
            {models.length === 0 ? (
              <p className="text-sm text-[#4A5568]">No models uploaded yet.</p>
            ) : (
              <div className="space-y-2">
                {models.map((model: BimModel) => (
                  <button
                    key={model.id}
                    onClick={() => setActiveModel(model.id)}
                    className={`w-full text-left px-3 py-2 text-sm transition-colors flex items-center justify-between group ${
                      activeModel === model.id ||
                      (!activeModel && selectedModel?.id === model.id)
                        ? "bg-[#1A1A1A] text-white border-l-2 border-[#A68B5B]"
                        : "text-[#4A5568] hover:text-white hover:bg-[#151515] border-l-2 border-transparent"
                    }`}
                  >
                    <span className="truncate pr-2">{model.name}</span>
                    <Box className="h-3 w-3 opacity-0 group-hover:opacity-100 transition-opacity" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Main 3D Viewer Area */}
        <div className="flex-1 relative bg-black flex flex-col">
          {/* Top Toolbar */}
          <div className="absolute top-4 left-4 right-4 flex justify-between z-10 pointer-events-none">
            <div className="bg-[#1A1A1A]/80 backdrop-blur-sm border border-[#2A2A2A] px-4 py-2 rounded pointer-events-auto">
              <p className="text-xs text-white">
                <span className="text-[#4A5568]">Active:</span>{" "}
                {selectedModel?.name || "No Model"}
              </p>
            </div>

            <div className="flex gap-2 pointer-events-auto">
              <button className="p-2 bg-[#1A1A1A]/80 backdrop-blur-sm border border-[#2A2A2A] rounded hover:bg-[#2A2A2A] text-white transition-colors">
                <Layers className="h-4 w-4" />
              </button>
              <button className="p-2 bg-[#1A1A1A]/80 backdrop-blur-sm border border-[#2A2A2A] rounded hover:bg-[#2A2A2A] text-white transition-colors">
                <Settings className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* 3D Canvas Placeholder */}
          <div className="flex-1 flex items-center justify-center relative overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-b from-[#111] to-black" />

            {/* Mock 3D Grid background */}
            <div
              className="absolute inset-0 opacity-10"
              style={{
                backgroundImage:
                  "linear-gradient(#A68B5B 1px, transparent 1px), linear-gradient(90deg, #A68B5B 1px, transparent 1px)",
                backgroundSize: "40px 40px",
                transform: "perspective(500px) rotateX(60deg) scale(2)",
                transformOrigin: "top center",
              }}
            />

            {models.length === 0 ? (
              <div className="z-10 text-center">
                <Box className="h-16 w-16 text-[#A68B5B] mx-auto mb-4 opacity-50" />
                <h3 className="text-xl font-light text-white mb-2">
                  No 3D Model Available
                </h3>
                <p className="text-[#4A5568] max-w-sm">
                  Upload an IFC or Revit file to view the building model and run
                  automated clash detection.
                </p>
              </div>
            ) : (
              <div className="z-10 flex flex-col items-center justify-center">
                {/* 3D Box CSS animation mock */}
                <div className="relative w-32 h-32 animate-[spin_10s_linear_infinite] [transform-style:preserve-3d]">
                  <div className="absolute inset-0 border-2 border-[#A68B5B]/50 bg-[#A68B5B]/10 [transform:translateZ(64px)] backdrop-blur-sm flex items-center justify-center text-xs text-[#A68B5B]">
                    FRONT
                  </div>
                  <div className="absolute inset-0 border-2 border-[#A68B5B]/50 bg-[#A68B5B]/10 [transform:translateZ(-64px)] backdrop-blur-sm flex items-center justify-center text-xs text-[#A68B5B]">
                    BACK
                  </div>
                  <div className="absolute inset-0 border-2 border-[#A68B5B]/50 bg-[#A68B5B]/10 [transform:rotateY(90deg)translateZ(64px)] backdrop-blur-sm flex items-center justify-center text-xs text-[#A68B5B]">
                    RIGHT
                  </div>
                  <div className="absolute inset-0 border-2 border-[#A68B5B]/50 bg-[#A68B5B]/10 [transform:rotateY(-90deg)translateZ(64px)] backdrop-blur-sm flex items-center justify-center text-xs text-[#A68B5B]">
                    LEFT
                  </div>
                  <div className="absolute inset-0 border-2 border-[#A68B5B]/50 bg-[#A68B5B]/10 [transform:rotateX(90deg)translateZ(64px)] backdrop-blur-sm flex items-center justify-center text-xs text-[#A68B5B]">
                    TOP
                  </div>
                  <div className="absolute inset-0 border-2 border-[#A68B5B]/50 bg-[#A68B5B]/10 [transform:rotateX(-90deg)translateZ(64px)] backdrop-blur-sm flex items-center justify-center text-xs text-[#A68B5B]">
                    BOTTOM
                  </div>
                </div>
                <div className="mt-16 bg-[#1A1A1A]/80 backdrop-blur-sm px-4 py-2 border border-[#2A2A2A] rounded flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-green-500 animate-pulse"></span>
                  <span className="text-xs text-white">
                    WebGL Renderer Active
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Sidebar - Clash Detection */}
        <div className="w-80 border-l border-[#1A1A1A] bg-[#0F0F0F] flex flex-col">
          <div className="p-4 border-b border-[#1A1A1A] flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[#4A5568] uppercase tracking-wider flex items-center gap-2">
              <AlertTriangle className="h-3 w-3 text-[#A68B5B]" />
              Clash Detection
            </h3>
            <span className="text-xs bg-[#1A1A1A] px-2 py-1 rounded text-white">
              {selectedModel?.clashes?.length || 0} Issues
            </span>
          </div>

          <div className="flex-1 overflow-auto p-4 space-y-3">
            {!selectedModel?.clashes || selectedModel.clashes.length === 0 ? (
              <div className="text-center py-8">
                <CheckCircle className="h-8 w-8 text-[#4A5568] mx-auto mb-2 opacity-50" />
                <p className="text-sm text-[#4A5568]">No clashes detected.</p>
              </div>
            ) : (
              selectedModel.clashes.map(
                (clash: BimClash & { reporter?: { name: string } }) => (
                  <div
                    key={clash.id}
                    className="bg-[#1A1A1A] border border-[#2A2A2A] p-3 rounded group hover:border-[#A68B5B] transition-colors cursor-pointer"
                  >
                    <div className="flex justify-between items-start mb-2">
                      <h4 className="text-sm text-white font-medium">
                        {clash.title}
                      </h4>
                      <span
                        className={`text-[10px] px-2 py-0.5 uppercase tracking-wide rounded ${
                          clash.status === "open"
                            ? "bg-red-900/50 text-red-400"
                            : "bg-green-900/50 text-green-400"
                        }`}
                      >
                        {clash.status}
                      </span>
                    </div>
                    <p className="text-xs text-[#4A5568] line-clamp-2 mb-3">
                      {clash.description || "No description provided."}
                    </p>
                    <div className="flex items-center justify-between border-t border-[#2A2A2A] pt-2">
                      <span className="text-[10px] text-[#4A5568]">
                        Reported by {clash.reporter?.name}
                      </span>
                      <button className="text-[10px] text-[#A68B5B] hover:text-white flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <Eye className="h-3 w-3" /> Focus
                      </button>
                    </div>
                  </div>
                ),
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
