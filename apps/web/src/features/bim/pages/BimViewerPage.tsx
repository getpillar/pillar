import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Box,
  Upload,
  AlertTriangle,
  Layers,
  Settings,
  CheckCircle,
  Eye,
  ChevronRight,
  Crosshair,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { bimApi } from "@/lib/api/bim.api";
import { bimKeys } from "@/lib/query-keys";
import { featureFlags } from "@/lib/feature-flags";
import type { BimModel, BimClash } from "@pillar/shared";
import { useProjectsList } from "@/features/projects/hooks/useProjects";
import {
  BimWebGlViewport,
  type BimInspectedElement,
  type BimLayerVisibility,
} from "@/features/bim/components/BimWebGlViewport";
import { BimUploadModal } from "@/features/bim/components/BimUploadModal";
import { BimClashModal } from "@/features/bim/components/BimClashModal";
import { buildSampleStructuralBayGlb } from "@/features/bim/utils/sampleGltfBuilder";

type BimModelWithRelations = BimModel & {
  clashes?: Array<BimClash & { reporter?: { name: string } }>;
};

export const BimViewerPage = () => {
  const params = useParams<{ id?: string; projectId?: string }>();
  const queryClient = useQueryClient();
  const { projects, isLoading: isLoadingProjects } = useProjectsList();

  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [activeModelId, setActiveModelId] = useState<string | null>(null);
  const [localSampleBuffer, setLocalSampleBuffer] =
    useState<ArrayBuffer | null>(null);

  const [showLayersPanel, setShowLayersPanel] = useState(false);
  const [showSettingsPanel, setShowSettingsPanel] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showClashModal, setShowClashModal] = useState(false);
  const [placeClashMode, setPlaceClashMode] = useState(false);
  const [pickedCoords, setPickedCoords] = useState<{
    x: number;
    y: number;
    z: number;
  } | null>(null);

  const [wireframe, setWireframe] = useState(false);
  const [layers, setLayers] = useState<BimLayerVisibility>({
    model: true,
    grid: true,
    axes: true,
    clashes: true,
  });
  const [resetCameraKey, setResetCameraKey] = useState(0);
  const [focusTarget, setFocusTarget] = useState<{
    x: number;
    y: number;
    z: number;
    key: number;
  } | null>(null);
  const [selectedElement, setSelectedElement] =
    useState<BimInspectedElement | null>(null);
  const [discoveredNodes, setDiscoveredNodes] = useState<BimInspectedElement[]>(
    [],
  );
  const [highlightedClashId, setHighlightedClashId] = useState<string | null>(
    null,
  );
  const [actionError, setActionError] = useState<string | null>(null);

  const activeProjectId =
    params.projectId ||
    params.id ||
    selectedProjectId ||
    (projects[0] as { id: string; name: string } | undefined)?.id ||
    "";

  const activeProject = (projects as Array<{ id: string; name: string }>).find(
    (p) => p.id === activeProjectId,
  );

  const {
    data: models = [],
    isLoading: isLoadingModels,
    error: modelsError,
  } = useQuery({
    queryKey: bimKeys.model(activeProjectId),
    queryFn: () => bimApi.getBimModels(activeProjectId),
    enabled: featureFlags.bimViewerEnabled && !!activeProjectId,
  });

  const resolvedModelId =
    models.find((m: BimModel) => m.id === activeModelId)?.id ??
    models[0]?.id ??
    "";

  const { data: selectedModelDetail } = useQuery({
    queryKey: [...bimKeys.models(), "detail", resolvedModelId],
    queryFn: () => bimApi.getBimModel(resolvedModelId),
    enabled: featureFlags.bimViewerEnabled && !!resolvedModelId,
  });

  const uploadFileMutation = useMutation({
    mutationFn: (formData: FormData) =>
      bimApi.uploadBimModel(activeProjectId, formData),
    onSuccess: (created) => {
      setLocalSampleBuffer(null);
      setActiveModelId(created.id);
      void queryClient.invalidateQueries({
        queryKey: bimKeys.model(activeProjectId),
      });
    },
  });

  const createByUrlMutation = useMutation({
    mutationFn: (payload: {
      name: string;
      fileUrl: string;
      version: number;
      urn?: string | null;
    }) => bimApi.createBimModel(activeProjectId, payload),
    onSuccess: (created) => {
      setLocalSampleBuffer(null);
      setActiveModelId(created.id);
      void queryClient.invalidateQueries({
        queryKey: bimKeys.model(activeProjectId),
      });
    },
  });

  const deleteModelMutation = useMutation({
    mutationFn: (id: string) => bimApi.deleteBimModel(id),
    onSuccess: () => {
      setActiveModelId(null);
      setSelectedElement(null);
      void queryClient.invalidateQueries({
        queryKey: bimKeys.model(activeProjectId),
      });
    },
  });

  const createClashMutation = useMutation({
    mutationFn: (payload: {
      title: string;
      description?: string;
      x: number;
      y: number;
      z: number;
    }) =>
      bimApi.createClash(resolvedModelId, {
        ...payload,
        status: "open",
      }),
    onSuccess: () => {
      setPlaceClashMode(false);
      void queryClient.invalidateQueries({
        queryKey: [...bimKeys.models(), "detail", resolvedModelId],
      });
    },
  });

  const updateClashMutation = useMutation({
    mutationFn: ({
      clashId,
      status,
    }: {
      clashId: string;
      status: "open" | "resolved" | "ignored";
    }) => bimApi.updateClash(resolvedModelId, clashId, { status }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: [...bimKeys.models(), "detail", resolvedModelId],
      });
    },
  });

  if (!featureFlags.bimViewerEnabled) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center min-h-[500px] bg-[#0F0F0F] p-8 text-center">
        <Box className="h-12 w-12 text-[#A68B5B] mb-4 opacity-70" />
        <h1 className="text-xl font-medium text-white mb-2">
          BIM 3D Viewer Disabled
        </h1>
        <p className="text-sm text-[#8A8A8A] max-w-md mb-6">
          The BIM 3D WebGL Viewer feature flag is disabled for this environment.
          Set{" "}
          <code className="text-[#D4B982]">VITE_BIM_VIEWER_ENABLED=true</code>{" "}
          to enable 3D model coordination.
        </p>
        <Link
          to={activeProjectId ? `/projects/${activeProjectId}` : "/projects"}
          className="px-4 py-2 text-xs font-medium bg-[#1A1A1A] hover:bg-[#2A2A2A] text-white border border-[#2E2E2E] rounded"
        >
          Back to Projects
        </Link>
      </div>
    );
  }

  if (isLoadingProjects || (activeProjectId && isLoadingModels)) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-[500px]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#A68B5B]" />
      </div>
    );
  }

  const fallbackSummaryModel = models.find(
    (m: BimModel) => m.id === resolvedModelId,
  ) as BimModelWithRelations | undefined;
  const selectedModel: BimModelWithRelations | undefined =
    selectedModelDetail ?? fallbackSummaryModel;

  const handleLoadLocalSample = async () => {
    setActionError(null);
    try {
      const buf = await buildSampleStructuralBayGlb();
      setLocalSampleBuffer(buf);
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : "Failed to build local GLB sample.",
      );
    }
  };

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
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-light text-white tracking-wide">
              BIM <span className="font-semibold text-[#A68B5B]">Viewer</span>
            </h1>
            <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-[#A68B5B]/15 text-[#D4B982] border border-[#A68B5B]/30">
              WebGL glTF
            </span>
          </div>
          <p className="text-sm text-[#8A8A8A] mt-1">
            Interactive 3D Model Inspection & Spatial Clash Coordination
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {!params.projectId && !params.id && projects.length > 1 && (
            <select
              value={activeProjectId}
              onChange={(e) => {
                setSelectedProjectId(e.target.value);
                setActiveModelId(null);
                setLocalSampleBuffer(null);
              }}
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
            type="button"
            onClick={() => void handleLoadLocalSample()}
            className="px-3 py-2 bg-[#141414] hover:bg-[#1E1E1E] border border-[#2E2E2E] text-[#D4B982] text-xs rounded transition-colors"
          >
            Preview Sample GLB
          </button>
          <button
            type="button"
            disabled={!activeProjectId}
            onClick={() => setShowUploadModal(true)}
            className="flex items-center gap-2 px-4 py-2 bg-[#A68B5B] hover:bg-[#B89D6D] text-black font-medium text-xs rounded transition-colors disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload 3D Model
          </button>
        </div>
      </div>

      {(modelsError || actionError) && (
        <div className="mx-8 mt-4 px-4 py-2.5 bg-red-950/40 border border-red-900/60 text-red-300 text-xs rounded">
          {actionError ||
            (modelsError instanceof Error
              ? modelsError.message
              : "Failed to load BIM models.")}
        </div>
      )}

      <div className="flex flex-1 overflow-hidden">
        {/* Left Sidebar - Models & Element Inspector */}
        <div className="w-64 border-r border-[#1A1A1A] bg-[#0F0F0F] flex flex-col overflow-y-auto">
          <div className="p-4 border-b border-[#1A1A1A]">
            <h3 className="text-xs font-semibold text-[#8A8A8A] uppercase tracking-wider mb-3">
              Project Models
            </h3>
            {models.length === 0 ? (
              <p className="text-xs text-[#6B7280]">No models uploaded yet.</p>
            ) : (
              <div className="space-y-1.5">
                {models.map((model: BimModel) => {
                  const isActive = selectedModel?.id === model.id;
                  return (
                    <div
                      key={model.id}
                      className={`flex items-center justify-between px-2.5 py-2 text-xs rounded transition-colors ${
                        isActive
                          ? "bg-[#1A1A1A] text-white border-l-2 border-[#A68B5B]"
                          : "text-[#8A8A8A] hover:text-white hover:bg-[#151515] border-l-2 border-transparent"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setLocalSampleBuffer(null);
                          setActiveModelId(model.id);
                        }}
                        className="flex-1 text-left truncate pr-2"
                      >
                        <div className="truncate font-medium">{model.name}</div>
                        <div className="text-[10px] text-[#6B7280]">
                          v{model.version}
                        </div>
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete model ${model.name}`}
                        onClick={() => deleteModelMutation.mutate(model.id)}
                        className="p-1 text-[#6B7280] hover:text-red-400"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Real Selected Mesh Inspector */}
          <div className="p-4 flex-1">
            <h3 className="text-xs font-semibold text-[#8A8A8A] uppercase tracking-wider mb-3">
              Element Inspector
            </h3>
            {!selectedElement ? (
              <p className="text-xs text-[#6B7280]">
                Click any 3D mesh in the viewport to inspect its geometry and
                dimensions.
              </p>
            ) : (
              <div
                className="space-y-2 text-xs bg-[#141414] border border-[#242424] rounded p-3"
                data-testid="bim-element-inspector"
              >
                <div>
                  <span className="text-[#6B7280] block text-[10px] uppercase">
                    Name
                  </span>
                  <span className="text-white font-medium break-all">
                    {selectedElement.name}
                  </span>
                </div>
                <div>
                  <span className="text-[#6B7280] block text-[10px] uppercase">
                    Material
                  </span>
                  <span className="text-[#D4B982]">
                    {selectedElement.materialName}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#222]">
                  <div>
                    <span className="text-[#6B7280] block text-[10px]">
                      Triangles
                    </span>
                    <span className="text-white">
                      {selectedElement.triangleCount.toLocaleString()}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#6B7280] block text-[10px]">
                      Vertices
                    </span>
                    <span className="text-white">
                      {selectedElement.vertexCount.toLocaleString()}
                    </span>
                  </div>
                </div>
                <div className="pt-1 border-t border-[#222]">
                  <span className="text-[#6B7280] block text-[10px]">
                    Bounding Box (m)
                  </span>
                  <span className="text-white font-mono text-[11px]">
                    {selectedElement.dimensions.x} ×{" "}
                    {selectedElement.dimensions.y} ×{" "}
                    {selectedElement.dimensions.z}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Main Three.js WebGL Area */}
        <div className="flex-1 relative bg-[#0B0B0C] flex flex-col">
          {/* Top Floating Toolbar */}
          <div className="absolute top-4 left-4 right-4 flex justify-between items-start z-20 pointer-events-none">
            <div className="bg-[#141414]/90 backdrop-blur-sm border border-[#2A2A2A] px-3.5 py-2 rounded pointer-events-auto">
              <p className="text-xs text-white">
                <span className="text-[#8A8A8A]">Active:</span>{" "}
                {localSampleBuffer
                  ? "Local Sample Bay (.glb preview)"
                  : selectedModel?.name || "No Model"}
              </p>
            </div>

            <div className="flex gap-2 pointer-events-auto relative">
              {selectedModel && (
                <button
                  type="button"
                  onClick={() => setPlaceClashMode((v) => !v)}
                  className={`px-3 py-2 text-xs rounded border flex items-center gap-1.5 transition-colors ${
                    placeClashMode
                      ? "bg-red-900/70 border-red-500 text-white"
                      : "bg-[#141414]/90 border-[#2A2A2A] text-white hover:bg-[#222]"
                  }`}
                >
                  <Crosshair className="h-3.5 w-3.5" />
                  {placeClashMode ? "Click 3D Point..." : "Place Clash"}
                </button>
              )}
              <button
                type="button"
                aria-label="Reset camera view"
                onClick={() => setResetCameraKey((k) => k + 1)}
                className="p-2 bg-[#141414]/90 backdrop-blur-sm border border-[#2A2A2A] rounded hover:bg-[#222] text-white transition-colors"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Toggle layers panel"
                onClick={() => {
                  setShowLayersPanel((v) => !v);
                  setShowSettingsPanel(false);
                }}
                className={`p-2 backdrop-blur-sm border rounded text-white transition-colors ${
                  showLayersPanel
                    ? "bg-[#A68B5B] text-black border-[#A68B5B]"
                    : "bg-[#141414]/90 border-[#2A2A2A] hover:bg-[#222]"
                }`}
              >
                <Layers className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Toggle viewer settings"
                onClick={() => {
                  setShowSettingsPanel((v) => !v);
                  setShowLayersPanel(false);
                }}
                className={`p-2 backdrop-blur-sm border rounded text-white transition-colors ${
                  showSettingsPanel
                    ? "bg-[#A68B5B] text-black border-[#A68B5B]"
                    : "bg-[#141414]/90 border-[#2A2A2A] hover:bg-[#222]"
                }`}
              >
                <Settings className="h-4 w-4" />
              </button>

              {/* Layers & Scene Nodes Popover */}
              {showLayersPanel && (
                <div className="absolute right-0 top-11 w-64 bg-[#141414] border border-[#2A2A2A] rounded-md shadow-xl p-4 space-y-3 z-30">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-white uppercase tracking-wider">
                      Scene Layers
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowLayersPanel(false)}
                      aria-label="Close layers panel"
                      className="text-[#8A8A8A] hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {(
                    [
                      {
                        key: "model",
                        label: "3D Structural Meshes",
                        checked: layers.model,
                        onToggle: (checked: boolean) =>
                          setLayers((prev) => ({ ...prev, model: checked })),
                      },
                      {
                        key: "clashes",
                        label: "Clash Pins",
                        checked: layers.clashes,
                        onToggle: (checked: boolean) =>
                          setLayers((prev) => ({ ...prev, clashes: checked })),
                      },
                      {
                        key: "grid",
                        label: "Reference Grid",
                        checked: layers.grid,
                        onToggle: (checked: boolean) =>
                          setLayers((prev) => ({ ...prev, grid: checked })),
                      },
                      {
                        key: "axes",
                        label: "Coordinate Axes",
                        checked: layers.axes,
                        onToggle: (checked: boolean) =>
                          setLayers((prev) => ({ ...prev, axes: checked })),
                      },
                    ] as const
                  ).map((layer) => (
                    <label
                      key={layer.key}
                      className="flex items-center justify-between text-xs text-[#D4D4D8] cursor-pointer"
                    >
                      <span>{layer.label}</span>
                      <input
                        type="checkbox"
                        checked={layer.checked}
                        onChange={(e) => layer.onToggle(e.target.checked)}
                        className="accent-[#A68B5B]"
                      />
                    </label>
                  ))}

                  {discoveredNodes.length > 0 && (
                    <div className="pt-2 border-t border-[#262626]">
                      <div className="text-[10px] uppercase text-[#8A8A8A] mb-1.5">
                        Loaded Meshes ({discoveredNodes.length})
                      </div>
                      <div className="max-h-40 overflow-y-auto space-y-1">
                        {discoveredNodes.map((node) => (
                          <button
                            key={node.uuid}
                            type="button"
                            onClick={() => setSelectedElement(node)}
                            className={`w-full text-left px-2 py-1 rounded text-[11px] truncate ${
                              selectedElement?.uuid === node.uuid
                                ? "bg-[#A68B5B]/20 text-[#D4B982]"
                                : "text-[#A3A3A3] hover:bg-[#1E1E1E] hover:text-white"
                            }`}
                          >
                            {node.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Display Settings Popover */}
              {showSettingsPanel && (
                <div className="absolute right-0 top-11 w-60 bg-[#141414] border border-[#2A2A2A] rounded-md shadow-xl p-4 space-y-3 z-30">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-white uppercase tracking-wider">
                      Renderer Settings
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowSettingsPanel(false)}
                      aria-label="Close settings panel"
                      className="text-[#8A8A8A] hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <label className="flex items-center justify-between text-xs text-[#D4D4D8] cursor-pointer">
                    <span>Wireframe Overlay</span>
                    <input
                      type="checkbox"
                      checked={wireframe}
                      onChange={(e) => setWireframe(e.target.checked)}
                      className="accent-[#A68B5B]"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setResetCameraKey((k) => k + 1)}
                    className="w-full py-1.5 text-xs bg-[#1E1E1E] hover:bg-[#2A2A2A] text-white rounded border border-[#333]"
                  >
                    Fit Camera to Model
                  </button>
                </div>
              )}
            </div>
          </div>

          <BimWebGlViewport
            model={selectedModel}
            localBufferOverride={localSampleBuffer}
            layers={layers}
            wireframe={wireframe}
            placeClashMode={placeClashMode}
            focusTarget={focusTarget}
            resetCameraKey={resetCameraKey}
            selectedElementUuid={selectedElement?.uuid ?? null}
            onSelectElement={setSelectedElement}
            onNodesDiscovered={setDiscoveredNodes}
            onSelectClash={(clashId) => setHighlightedClashId(clashId)}
            onPickCoordinate={(coords) => {
              setPickedCoords(coords);
              setPlaceClashMode(false);
              setShowClashModal(true);
            }}
          />
        </div>

        {/* Right Sidebar - Clash Detection */}
        <div className="w-80 border-l border-[#1A1A1A] bg-[#0F0F0F] flex flex-col">
          <div className="p-4 border-b border-[#1A1A1A] flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[#8A8A8A] uppercase tracking-wider flex items-center gap-2">
              <AlertTriangle className="h-3.5 w-3.5 text-[#A68B5B]" />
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
                <p className="text-sm text-[#6B7280] mb-3">
                  No clashes detected.
                </p>
                {selectedModel && (
                  <button
                    type="button"
                    onClick={() => {
                      setPickedCoords({ x: 0, y: 1.5, z: 0 });
                      setShowClashModal(true);
                    }}
                    className="px-3 py-1.5 text-xs bg-[#1A1A1A] hover:bg-[#252525] text-[#D4B982] border border-[#2E2E2E] rounded"
                  >
                    Log Clash Manually
                  </button>
                )}
              </div>
            ) : (
              selectedModel.clashes.map((clash) => (
                <div
                  key={clash.id}
                  className={`bg-[#141414] border p-3 rounded group transition-colors ${
                    highlightedClashId === clash.id
                      ? "border-[#A68B5B]"
                      : "border-[#262626] hover:border-[#A68B5B]/60"
                  }`}
                >
                  <div className="flex justify-between items-start mb-1.5 gap-2">
                    <h4 className="text-sm text-white font-medium">
                      {clash.title}
                    </h4>
                    <span
                      className={`text-[10px] px-2 py-0.5 uppercase tracking-wide rounded shrink-0 ${
                        clash.status === "open"
                          ? "bg-red-900/50 text-red-400"
                          : clash.status === "resolved"
                            ? "bg-green-900/50 text-green-400"
                            : "bg-zinc-800 text-zinc-400"
                      }`}
                    >
                      {clash.status}
                    </span>
                  </div>
                  <p className="text-xs text-[#8A8A8A] line-clamp-2 mb-2">
                    {clash.description || "No description provided."}
                  </p>
                  <div className="text-[10px] font-mono text-[#6B7280] mb-2">
                    ({(clash.x ?? 0).toFixed(1)}, {(clash.y ?? 0).toFixed(1)},{" "}
                    {(clash.z ?? 0).toFixed(1)})
                  </div>
                  <div className="flex items-center justify-between border-t border-[#222] pt-2 gap-2">
                    <span className="text-[10px] text-[#6B7280] truncate">
                      {clash.reporter?.name
                        ? `By ${clash.reporter.name}`
                        : "Reported clash"}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      {clash.status !== "resolved" && (
                        <button
                          type="button"
                          onClick={() =>
                            updateClashMutation.mutate({
                              clashId: clash.id,
                              status: "resolved",
                            })
                          }
                          className="text-[10px] text-emerald-400 hover:text-emerald-300"
                        >
                          Resolve
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setHighlightedClashId(clash.id);
                          setFocusTarget({
                            x: clash.x ?? 0,
                            y: clash.y ?? 1,
                            z: clash.z ?? 0,
                            key: Date.now(),
                          });
                        }}
                        className="text-[10px] text-[#A68B5B] hover:text-white flex items-center gap-1"
                      >
                        <Eye className="h-3 w-3" /> Focus
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <BimUploadModal
        isOpen={showUploadModal}
        onClose={() => setShowUploadModal(false)}
        onUploadFile={async (formData) => {
          await uploadFileMutation.mutateAsync(formData);
        }}
        onCreateByUrl={async (payload) => {
          await createByUrlMutation.mutateAsync(payload);
        }}
        isSubmitting={
          uploadFileMutation.isPending || createByUrlMutation.isPending
        }
      />

      <BimClashModal
        isOpen={showClashModal}
        initialCoords={pickedCoords}
        onClose={() => setShowClashModal(false)}
        onSubmit={async (payload) => {
          await createClashMutation.mutateAsync(payload);
        }}
        isSubmitting={createClashMutation.isPending}
      />
    </div>
  );
};
