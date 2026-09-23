import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { workerApi } from "@/lib/api";
import { laborKeys } from "@/lib/query-keys";
import type { CreateWorkerInput } from "@pillar/shared";
import { toast } from "sonner";
import { getErrorMessage } from "@/lib/utils";

export function useWorkers() {
  const queryClient = useQueryClient();
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [tradeFilter, setTradeFilter] = useState("");

  const { data: workers, isLoading } = useQuery({
    queryKey: laborKeys.workersList(tradeFilter),
    queryFn: () =>
      workerApi.getWorkers(tradeFilter ? { trade: tradeFilter } : undefined),
  });

  const createMutation = useMutation({
    mutationFn: workerApi.createWorker,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: laborKeys.workersList() });
      setIsCreateModalOpen(false);
      toast.success("Worker created successfully");
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, "Failed to create worker"));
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
