import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { materialsApi } from "@/lib/api";
import { inventoryKeys } from "@/lib/query-keys";
import { toast } from "sonner";

export function useInventory() {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterStatus, setFilterStatus] = useState("");

  const { data: summary, isLoading: isLoadingSummary } = useQuery({
    queryKey: inventoryKeys.summary(projectId!),
    queryFn: () => materialsApi.getSummary(projectId!),
    enabled: !!projectId,
  });

  const { data: materials, isLoading: isLoadingMaterials } = useQuery({
    queryKey: inventoryKeys.materials(projectId!, filterStatus),
    queryFn: () =>
      materialsApi.getProjectMaterials(
        projectId!,
        filterStatus ? { status: filterStatus } : undefined,
      ),
    enabled: !!projectId,
  });

  const handleScan = async (qrCode: string) => {
    try {
      const result = await materialsApi.scanQrCode(qrCode);
      if (result && result.id) {
        navigate(`/projects/${projectId}/inventory/${result.id}`);
      }
    } catch {
      toast.error("Material not found for this QR code.");
    }
  };

  const filteredMaterials = materials?.filter(
    (m) =>
      m.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      m.sku.toLowerCase().includes(searchTerm.toLowerCase()),
  );

  return {
    projectId,
    isScannerOpen,
    setIsScannerOpen,
    searchTerm,
    setSearchTerm,
    filterStatus,
    setFilterStatus,
    summary,
    isLoadingSummary,
    materials,
    isLoadingMaterials,
    filteredMaterials,
    handleScan,
  };
}
