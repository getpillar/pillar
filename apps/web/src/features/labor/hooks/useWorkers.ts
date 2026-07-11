import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { workerApi } from "@/lib/api";
import type { CreateWorkerInput } from "@pillar/shared";

export function useWorkers() {
  const queryClient = useQueryClient();
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [tradeFilter, setTradeFilter] = useState("");

  const { data: workers, isLoading } = useQuery({
    queryKey: ["workers", tradeFilter],
    queryFn: () =>
      workerApi.getWorkers(tradeFilter ? { trade: tradeFilter } : undefined),
  });

  const createMutation = useMutation({
    mutationFn: workerApi.createWorker,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workers"] });
      setIsCreateModalOpen(false);
    },
    onError: (error: unknown) => {
      alert(
        (error as { response?: { data?: { error?: string } } }).response?.data
          ?.error || "Failed to create worker",
      );
    },
  });

  const handleCreate = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const payload: CreateWorkerInput = {
      name: formData.get("name") as string,
      role: formData.get("role") as string,
      trade: (formData.get("trade") as string) || undefined,
      classification:
        (formData.get("classification") as string) || "journeyman",
      maxHoursPerWeek: Number(formData.get("maxHoursPerWeek")) || 40,
      employeeId: (formData.get("employeeId") as string) || undefined,
      status: "active",
      overtimeAllowed: true,
    };
    createMutation.mutate(payload);
  };

  return {
    isCreateModalOpen,
    setIsCreateModalOpen,
    tradeFilter,
    setTradeFilter,
    workers,
    isLoading,
    createMutation,
    handleCreate,
  };
}
