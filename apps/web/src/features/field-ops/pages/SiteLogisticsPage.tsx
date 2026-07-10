import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams, Link } from "react-router-dom";
import { useState, useRef, DragEvent } from "react";
import {
  ArrowLeft,
  Plus,
  Map,
  X,
  Cross,
  Users,
  Trash2,
  Bath,
  MapPin,
} from "lucide-react";
import { siteLogisticsApi } from "@/lib/api";
import { PageHeader, EmptyState } from "@/components/ui";
import {
  SiteLogisticsMarker,
  SiteLogisticsMarkerType,
  SiteLogisticsPlan,
} from "@pillar/shared";

const MARKER_ICONS: Record<SiteLogisticsMarkerType, React.ReactNode> = {
  first_aid: <Cross className="h-5 w-5 text-red-500" />,
  muster_point: <Users className="h-5 w-5 text-green-500" />,
  dumpster: <Trash2 className="h-5 w-5 text-yellow-500" />,
  restroom: <Bath className="h-5 w-5 text-blue-500" />,
};

const MARKER_LABELS: Record<SiteLogisticsMarkerType, string> = {
  first_aid: "First Aid Kit",
  muster_point: "Muster Point",
  dumpster: "Dumpster",
  restroom: "Restroom",
};

export function SiteLogisticsPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();

  const [activePlanId, setActivePlanId] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newPlanName, setNewPlanName] = useState("");
  const [mapUrlInput, setMapUrlInput] = useState("");

  const mapContainerRef = useRef<HTMLDivElement>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["site-logistics", projectId],
    queryFn: () => siteLogisticsApi.listByProject(projectId!),
    enabled: !!projectId,
  });

  const createMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      siteLogisticsApi.create(data),
    onSuccess: (res) => {
      queryClient.invalidateQueries({
        queryKey: ["site-logistics", projectId],
      });
      setShowCreateModal(false);
      setNewPlanName("");
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      setActivePlanId((res.data as any).data.id);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Record<string, unknown> }) =>
      siteLogisticsApi.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["site-logistics", projectId],
      });
    },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const plans: SiteLogisticsPlan[] = (data?.data?.data as any[]) ?? [];
  const activePlan = plans.find((p) => p.id === activePlanId) || plans[0];

  const handleCreatePlan = () => {
    if (!newPlanName) return;
    createMutation.mutate({
      projectId,
      name: newPlanName,
    });
  };

  const handleSetMapUrl = () => {
    if (!mapUrlInput || !activePlan) return;
    updateMutation.mutate({
      id: activePlan.id,
      data: { mapUrl: mapUrlInput },
    });
  };

  const handleDragStart = (e: DragEvent, type: SiteLogisticsMarkerType) => {
    e.dataTransfer.setData("markerType", type);
  };

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    if (!activePlan || !mapContainerRef.current) return;

    const type = e.dataTransfer.getData(
      "markerType",
    ) as SiteLogisticsMarkerType;
    if (!type) return;

    const rect = mapContainerRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;

    const newMarker: SiteLogisticsMarker = {
      id: crypto.randomUUID(),
      type,
      x,
      y,
      // eslint-disable-next-line security/detect-object-injection
      label: MARKER_LABELS[type],
    };

    updateMutation.mutate({
      id: activePlan.id,
      data: { markers: [...(activePlan.markers || []), newMarker] },
    });
  };

  const handleRemoveMarker = (markerId: string) => {
    if (!activePlan) return;
    updateMutation.mutate({
      id: activePlan.id,
      data: { markers: activePlan.markers.filter((m) => m.id !== markerId) },
    });
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border border-[#A68B5B] border-t-transparent animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full min-h-[calc(100vh-100px)]">
      <div className="mb-6 shrink-0">
        <Link
          to={`/projects/${projectId}`}
          className="inline-flex items-center gap-2 text-sm text-[#718096] hover:text-[#A68B5B] transition-colors mb-4"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Project
        </Link>
        <PageHeader
          label="Field Operations"
          title="Site Logistics Plan"
          description="Manage site maps and track locations for first aid, dumpsters, muster points, and restrooms."
          actions={
            <button
              onClick={() => setShowCreateModal(true)}
              className="flex items-center gap-2 px-5 py-2.5 border border-[#A68B5B] text-[#A68B5B] text-xs font-medium tracking-[0.1em] uppercase hover:bg-[#A68B5B] hover:text-[#0A0A0A] transition-all duration-500"
            >
              <Plus className="h-4 w-4" />
              New Plan
            </button>
          }
        />
      </div>

      {plans.length === 0 ? (
        <EmptyState
          icon={<Map className="h-6 w-6 text-[#4A5568]" strokeWidth={1.5} />}
          title="No site logistics plans"
          description="Create your first site logistics plan to start dropping safety and operational markers."
          action={
            <button
              onClick={() => setShowCreateModal(true)}
              className="px-5 py-2.5 border border-[#A68B5B] text-[#A68B5B] text-xs font-medium tracking-[0.1em] uppercase hover:bg-[#A68B5B] hover:text-[#0A0A0A] transition-all duration-500"
            >
              New Plan
            </button>
          }
        />
      ) : (
        <div className="flex flex-1 gap-6 min-h-[600px]">
          {/* Sidebar */}
          <div className="w-64 shrink-0 flex flex-col gap-6">
            <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-4">
              <h3 className="text-white font-medium mb-3 text-sm tracking-wider uppercase">
                Plans
              </h3>
              <div className="space-y-2">
                {plans.map((plan) => (
                  <button
                    key={plan.id}
                    onClick={() => setActivePlanId(plan.id)}
                    className={`w-full text-left px-3 py-2 text-sm transition-colors flex items-center gap-2 ${
                      activePlanId === plan.id ||
                      (!activePlanId && activePlan?.id === plan.id)
                        ? "bg-[#A68B5B]/10 text-[#A68B5B] border border-[#A68B5B]/30"
                        : "text-[#718096] hover:text-white border border-transparent hover:border-[#1A1A1A]"
                    }`}
                  >
                    <MapPin className="h-4 w-4" />
                    {plan.name}
                  </button>
                ))}
              </div>
            </div>

            {activePlan?.mapUrl && (
              <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-4">
                <h3 className="text-white font-medium mb-3 text-sm tracking-wider uppercase">
                  Markers
                </h3>
                <p className="text-xs text-[#718096] mb-4">
                  Drag and drop markers onto the map
                </p>
                <div className="space-y-3">
                  {(Object.keys(MARKER_ICONS) as SiteLogisticsMarkerType[]).map(
                    (type) => (
                      <div
                        key={type}
                        draggable
                        onDragStart={(e) => handleDragStart(e, type)}
                        className="flex items-center gap-3 p-3 bg-[#111111] border border-[#1A1A1A] hover:border-[#A68B5B]/50 cursor-grab active:cursor-grabbing transition-colors"
                      >
                        <div className="bg-[#111111]/5 p-2 rounded-sm">
                          {/* eslint-disable-next-line security/detect-object-injection */}
                          {MARKER_ICONS[type]}
                        </div>
                        <span className="text-sm text-white">
                          {/* eslint-disable-next-line security/detect-object-injection */}
                          {MARKER_LABELS[type]}
                        </span>
                      </div>
                    ),
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Main Map Area */}
          <div className="flex-1 bg-[#0A0A0A] border border-[#1A1A1A] flex flex-col relative overflow-hidden">
            {!activePlan?.mapUrl ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                <div className="w-16 h-16 bg-[#111111] border border-[#1A1A1A] rounded-full flex items-center justify-center mb-6">
                  <Map className="h-8 w-8 text-[#A68B5B]" />
                </div>
                <h2 className="text-xl text-white font-light tracking-wide mb-2">
                  Upload Site Map
                </h2>
                <p className="text-[#718096] max-w-md mb-8">
                  Provide a direct URL to the image for this logistics plan.
                  This map will be used as the background for dropping markers.
                </p>
                <div className="flex gap-3 w-full max-w-md">
                  <input
                    type="url"
                    value={mapUrlInput}
                    onChange={(e) => setMapUrlInput(e.target.value)}
                    placeholder="https://example.com/map.jpg"
                    className="flex-1 px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm placeholder-[#4A5568] focus:outline-none focus:border-[#A68B5B] transition-colors"
                  />
                  <button
                    onClick={handleSetMapUrl}
                    disabled={!mapUrlInput || updateMutation.isPending}
                    className="px-6 py-2.5 bg-[#A68B5B] text-[#0A0A0A] text-xs font-medium uppercase tracking-wider hover:bg-[#B89C6C] transition-colors disabled:opacity-50"
                  >
                    Save Map
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex-1 relative overflow-auto bg-[#111111] flex items-center justify-center p-4">
                {/* We use a container that fits the image and centers it */}
                <div
                  ref={mapContainerRef}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={handleDrop}
                  className="relative max-w-full max-h-full inline-block shadow-2xl"
                >
                  <img
                    src={activePlan.mapUrl}
                    alt="Site Logistics Plan"
                    className="max-w-full max-h-[800px] object-contain block pointer-events-none"
                    draggable={false}
                  />

                  {activePlan.markers?.map((marker) => (
                    <div
                      key={marker.id}
                      className="absolute group -translate-x-1/2 -translate-y-1/2"
                      style={{ left: `${marker.x}%`, top: `${marker.y}%` }}
                    >
                      <div className="bg-[#111111] p-1.5 rounded-full shadow-lg border-2 border-white relative cursor-pointer hover:scale-110 transition-transform">
                        {MARKER_ICONS[marker.type]}

                        <button
                          onClick={() => handleRemoveMarker(marker.id)}
                          className="absolute -top-2 -right-2 bg-red-950/200 text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="absolute top-full left-1/2 -translate-x-1/2 mt-2 bg-black/80 backdrop-blur-sm text-white text-[10px] px-2 py-1 whitespace-nowrap rounded opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                        {marker.label}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] w-full max-w-md">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#1A1A1A]">
              <h2 className="text-white font-medium">
                New Site Logistics Plan
              </h2>
              <button
                onClick={() => setShowCreateModal(false)}
                className="text-[#4A5568] hover:text-white transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6">
              <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                Plan Name *
              </label>
              <input
                type="text"
                value={newPlanName}
                onChange={(e) => setNewPlanName(e.target.value)}
                placeholder="e.g., Level 1, Exterior Site"
                className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm placeholder-[#4A5568] focus:outline-none focus:border-[#A68B5B] transition-colors"
              />
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-[#1A1A1A]">
              <button
                onClick={() => setShowCreateModal(false)}
                className="px-5 py-2.5 text-xs text-[#718096] hover:text-white transition-colors uppercase tracking-wider"
              >
                Cancel
              </button>
              <button
                onClick={handleCreatePlan}
                disabled={!newPlanName || createMutation.isPending}
                className="px-5 py-2.5 bg-[#A68B5B] text-[#0A0A0A] text-xs font-medium uppercase tracking-wider hover:bg-[#B89C6C] transition-colors disabled:opacity-50"
              >
                {createMutation.isPending ? "Creating..." : "Create Plan"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
