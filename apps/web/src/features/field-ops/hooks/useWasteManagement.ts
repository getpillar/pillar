import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { wasteManagementApi } from "@/lib/api";
import { fieldOpsKeys } from "@/lib/query-keys";

export interface CreateForm {
  swapDate: string;
  haulerCompany: string;
  dumpsterSize: string;
  wasteType: string;
  disposalMethod: string;
  estimatedTons: string;
  actualTons: string;
  cost: string;
  ticketNumber: string;
  location: string;
  notes: string;
}

export const defaultForm: CreateForm = {
  swapDate: new Date().toISOString().split("T")[0],
  haulerCompany: "",
  dumpsterSize: "20yd",
  wasteType: "construction",
  disposalMethod: "landfill",
  estimatedTons: "",
  actualTons: "",
  cost: "",
  ticketNumber: "",
  location: "",
  notes: "",
};

export interface SummaryData {
  totalSwaps: number;
  totalTons: number;
  recycledTons: number;
  recyclingRate: number;
  totalCost: number;
}

export function useWasteManagement() {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState<CreateForm>(defaultForm);

  const qk = fieldOpsKeys.wasteManagement(projectId!);

  const { data, isLoading } = useQuery({
    queryKey: qk,
    queryFn: () => wasteManagementApi.listByProject(projectId!),
    enabled: !!projectId,
  });

  const { data: summaryData } = useQuery({
    queryKey: [...qk, "summary"],
    queryFn: () => wasteManagementApi.summary(projectId!),
    enabled: !!projectId,
  });

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      wasteManagementApi.create(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk });
      setShowCreate(false);
      setForm(defaultForm);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => wasteManagementApi.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk });
    },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let swaps = (data?.data?.data as any[]) ?? [];
  const summary = (summaryData?.data?.data as SummaryData) ?? null;

  if (filter) {
    swaps = swaps.filter((s) => s.disposalMethod === filter);
  }

  const handleCreate = () => {
    createMutation.mutate({
      projectId,
      swapDate: form.swapDate,
      haulerCompany: form.haulerCompany || undefined,
      dumpsterSize: form.dumpsterSize,
      wasteType: form.wasteType,
      disposalMethod: form.disposalMethod,
      estimatedTons: form.estimatedTons
        ? Number(form.estimatedTons)
        : undefined,
      actualTons: form.actualTons ? Number(form.actualTons) : undefined,
      cost: form.cost ? Number(form.cost) : undefined,
      ticketNumber: form.ticketNumber || undefined,
      location: form.location || undefined,
      notes: form.notes || undefined,
    });
  };

  return {
    projectId,
    filter,
    setFilter,
    showCreate,
    setShowCreate,
    form,
    setForm,
    isLoading,
    swaps,
    summary,
    createMutation,
    deleteMutation,
    handleCreate,
  };
}
