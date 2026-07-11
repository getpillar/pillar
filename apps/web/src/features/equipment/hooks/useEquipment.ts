import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { equipmentApi } from "@/lib/api";
import type { Equipment } from "@pillar/shared";

export function useEquipment() {
  const [filter, setFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");

  const { data, isLoading } = useQuery<{ success: boolean; data: Equipment[] }>(
    {
      queryKey: ["equipment", filter, categoryFilter],
      queryFn: () => {
        const params: Record<string, string> = {};
        if (filter !== "all") params.status = filter;
        if (categoryFilter !== "all") params.category = categoryFilter;
        return equipmentApi.list(params).then((res) => res.data);
      },
    },
  );

  const equipmentList = data?.data || [];

  return {
    filter,
    setFilter,
    categoryFilter,
    setCategoryFilter,
    equipmentList,
    isLoading,
  };
}
