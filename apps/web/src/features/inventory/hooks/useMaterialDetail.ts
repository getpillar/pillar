import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { materialsApi } from "@/lib/api";
import { inventoryKeys } from "@/lib/query-keys";

export function useMaterialDetail() {
  const { projectId, materialId } = useParams<{
    projectId: string;
    materialId: string;
  }>();
  const [isLogTransactionOpen, setIsLogTransactionOpen] = useState(false);

  const { data: material, isLoading } = useQuery({
    queryKey: inventoryKeys.material(materialId!),
    queryFn: () => materialsApi.getMaterial(materialId!),
    enabled: !!materialId,
  });

  return {
    projectId,
    materialId,
    isLogTransactionOpen,
    setIsLogTransactionOpen,
    material,
    isLoading,
  };
}
