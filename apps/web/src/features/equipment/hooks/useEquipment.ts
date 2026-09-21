import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { equipmentApi } from "@/lib/api";
import { equipmentKeys } from "@/lib/query-keys";
import { toast } from "sonner";
import type { Equipment, CreateEquipmentInput } from "@pillar/shared";

export function useEquipment() {
  const [filter, setFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery<{ success: boolean; data: Equipment[] }>(
    {
      queryKey: equipmentKeys.list(filter, categoryFilter),
      queryFn: () => {
        const params: Record<string, string> = {};
        if (filter !== "all") params.status = filter;
        if (categoryFilter !== "all") params.category = categoryFilter;
        return equipmentApi.list(params).then((res) => res.data);
      },
    },
  );

  const createMutation = useMutation({
    mutationFn: (newEquipment: CreateEquipmentInput) =>
      equipmentApi.create(newEquipment),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: equipmentKeys.all });
      toast.success("Equipment asset created successfully");
      setIsCreateOpen(false);
    },
    onError: (err: unknown) => {
      const error = err as {
        response?: { data?: { error?: { message?: string } | string } };
      };
      const msg =
        typeof error.response?.data?.error === "object"
          ? error.response?.data?.error?.message
          : error.response?.data?.error;
      toast.error(msg || "Failed to create equipment asset");
    },
  });

  const equipmentList = data?.data || [];

  return {
    filter,
    setFilter,
    categoryFilter,
    setCategoryFilter,
    equipmentList,
    isLoading,
    isCreateOpen,
    setIsCreateOpen,
    createMutation,
  };
}
