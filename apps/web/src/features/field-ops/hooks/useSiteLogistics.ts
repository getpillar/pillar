import { useState, useRef, DragEvent } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { siteLogisticsApi } from "@/lib/api";
import { fieldOpsKeys } from "@/lib/query-keys";
import {
  SiteLogisticsMarker,
  SiteLogisticsMarkerType,
  SiteLogisticsPlan,
  CreateSiteLogisticsPlanInput,
  UpdateSiteLogisticsPlanInput,
} from "@pillar/shared";

export const MARKER_LABELS: Record<SiteLogisticsMarkerType, string> = {
  first_aid: "First Aid Kit",
  muster_point: "Muster Point",
  dumpster: "Dumpster",
  restroom: "Restroom",
};

export function useSiteLogistics() {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();

  const [activePlanId, setActivePlanId] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newPlanName, setNewPlanName] = useState("");
  const [mapUrlInput, setMapUrlInput] = useState("");

  const mapContainerRef = useRef<HTMLDivElement>(null);

  const { data, isLoading } = useQuery({
    queryKey: fieldOpsKeys.siteLogistics(projectId!),
    queryFn: () => siteLogisticsApi.listByProject(projectId!),
    enabled: !!projectId,
  });

  const createMutation = useMutation({
    mutationFn: (data: CreateSiteLogisticsPlanInput) =>
      siteLogisticsApi.create(data),
    onSuccess: (res) => {
      queryClient.invalidateQueries({
        queryKey: fieldOpsKeys.siteLogistics(projectId!),
      });
      setShowCreateModal(false);
      setNewPlanName("");
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      setActivePlanId((res.data as any).data.id);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: UpdateSiteLogisticsPlanInput;
    }) => siteLogisticsApi.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: fieldOpsKeys.siteLogistics(projectId!),
      });
    },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const plans: SiteLogisticsPlan[] = (data?.data?.data as any[]) ?? [];
  const activePlan = plans.find((p) => p.id === activePlanId) || plans[0];

  const handleCreatePlan = () => {
    if (!newPlanName) return;
    createMutation.mutate({
      projectId: projectId!,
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

  return {
    updateMutation,
    createMutation,
    projectId,
    activePlanId,
    setActivePlanId,
    showCreateModal,
    setShowCreateModal,
    newPlanName,
    setNewPlanName,
    mapUrlInput,
    setMapUrlInput,
    mapContainerRef,
    isLoading,
    plans,
    activePlan,
    handleCreatePlan,
    handleSetMapUrl,
    handleDragStart,
    handleDrop,
    handleRemoveMarker,
  };
}
