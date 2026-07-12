import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { utilityLocateApi } from "@/lib/api";
import { fieldOpsKeys } from "@/lib/query-keys";

export interface CreateForm {
  ticketNumber: string;
  utilityCompany: string;
  requestedAt: string;
  expiresAt: string;
  notes: string;
}

export const defaultForm: CreateForm = {
  ticketNumber: "",
  utilityCompany: "",
  requestedAt: "",
  expiresAt: "",
  notes: "",
};

export function useUtilityLocates() {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState<CreateForm>(defaultForm);

  const { data, isLoading } = useQuery({
    queryKey: fieldOpsKeys.utilityLocates(projectId!),
    queryFn: () => utilityLocateApi.listByProject(projectId!),
    enabled: !!projectId,
  });

  const createMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      utilityLocateApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: fieldOpsKeys.utilityLocates(projectId!),
      });
      setShowCreate(false);
      setForm(defaultForm);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Record<string, unknown> }) =>
      utilityLocateApi.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: fieldOpsKeys.utilityLocates(projectId!),
      });
    },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let locates = (data?.data?.data as any[]) ?? [];

  if (statusFilter) {
    locates = locates.filter((locate) => locate.status === statusFilter);
  }

  const handleCreate = () => {
    createMutation.mutate({
      projectId,
      ticketNumber: form.ticketNumber,
      utilityCompany: form.utilityCompany || undefined,
      requestedAt: form.requestedAt || undefined,
      expiresAt: form.expiresAt || undefined,
      notes: form.notes || undefined,
    });
  };

  return {
    projectId,
    statusFilter,
    setStatusFilter,
    showCreate,
    setShowCreate,
    form,
    setForm,
    isLoading,
    locates,
    createMutation,
    updateMutation,
    handleCreate,
  };
}
