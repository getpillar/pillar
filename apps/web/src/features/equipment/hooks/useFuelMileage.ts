import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { fuelMileageApi } from "@/lib/api";
import { equipmentKeys } from "@/lib/query-keys";

export const TRIP_BADGE: Record<string, string> = {
  business: "bg-green-500/10 text-green-400 border-green-500/20",
  commute: "bg-yellow-500/10 text-yellow-400 border-yellow-500/20",
  personal: "bg-gray-500/10 text-gray-400 border-gray-500/20",
};

export function useFuelMileage() {
  const { equipmentId, projectId } = useParams<{
    equipmentId?: string;
    projectId?: string;
  }>();
  const [activeTab, setActiveTab] = useState<"fuel" | "mileage">("fuel");
  const [showFuelForm, setShowFuelForm] = useState(false);
  const [showMileageForm, setShowMileageForm] = useState(false);
  const [year] = useState(new Date().getFullYear());

  const fuelLogsQuery = useQuery({
    queryKey: equipmentKeys.fuelLogs(equipmentId ?? projectId!),
    queryFn: () =>
      equipmentId
        ? fuelMileageApi.getFuelLogsByEquipment(equipmentId, { limit: 50 })
        : fuelMileageApi.getFuelLogsByProject(projectId!, { limit: 50 }),
    enabled: !!(equipmentId || projectId),
  });

  const fuelSummaryQuery = useQuery({
    queryKey: equipmentKeys.fuelSummary(equipmentId ?? projectId!),
    queryFn: () =>
      equipmentId
        ? fuelMileageApi.getFuelSummaryByEquipment(equipmentId)
        : fuelMileageApi.getFuelSummaryByProject(projectId!),
    enabled: !!(equipmentId || projectId),
  });

  const mileageLogsQuery = useQuery({
    queryKey: equipmentKeys.mileageLogs(equipmentId ?? projectId!),
    queryFn: () =>
      equipmentId
        ? fuelMileageApi.getMileageLogsByEquipment(equipmentId, { limit: 50 })
        : fuelMileageApi.getMileageLogsByProject(projectId!, { limit: 50 }),
    enabled: !!(equipmentId || projectId),
  });

  const mileageSummaryQuery = useQuery({
    queryKey: equipmentKeys.mileageSummary(year),
    queryFn: () => fuelMileageApi.getMileageSummaryYearly(year),
  });

  const fuelLogs = fuelLogsQuery.data?.data ?? [];
  const fuelSummary = fuelSummaryQuery.data;
  const mileageLogs = mileageLogsQuery.data?.data ?? [];
  const mileageSummary = mileageSummaryQuery.data;
  const trendData: { month: string; gallons: number; cost: number }[] = [];

  const isLoading =
    fuelLogsQuery.isLoading ||
    fuelSummaryQuery.isLoading ||
    mileageLogsQuery.isLoading ||
    mileageSummaryQuery.isLoading;

  return {
    trendData,
    equipmentId,
    projectId,
    activeTab,
    setActiveTab,
    showFuelForm,
    setShowFuelForm,
    showMileageForm,
    setShowMileageForm,
    year,
    fuelLogs,
    fuelSummary,
    mileageLogs,
    mileageSummary,
    isLoading,
  };
}
