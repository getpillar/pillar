import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { permitsApi } from "@/lib/api/permits.api";
import { permitKeys } from "@/lib/query-keys";
import type {
  CreatePermitInput,
  UpdatePermitInput,
  ApprovePermitInput,
  PermitStatus,
  Permit,
} from "@pillar/shared";

export function usePermits() {
  const { projectId } = useParams<{ projectId: string }>();
  const [showCreate, setShowCreate] = useState(false);
  const [statusFilter, setStatusFilter] = useState<PermitStatus | "all">("all");
  const [page, setPage] = useState(1);
  const [limit] = useState(20);
  const queryClient = useQueryClient();

  const queryParams = {
    page,
    limit,
    ...(statusFilter !== "all" ? { status: statusFilter } : {}),
  };

  const { data, isLoading, isFetching } = useQuery({
    queryKey: permitKeys.list(projectId, queryParams),
    queryFn: () =>
      permitsApi.listByProject(projectId!, queryParams).then((res) => res.data),
    enabled: !!projectId,
  });

  const invalidatePermits = () => {
    queryClient.invalidateQueries({ queryKey: permitKeys.all });
  };

  const createMutation = useMutation({
    mutationFn: (newPermit: CreatePermitInput) =>
      permitsApi
        .create({ ...newPermit, projectId: projectId! })
        .then((res) => res.data.data),
    onSuccess: () => {
      invalidatePermits();
      setShowCreate(false);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdatePermitInput }) =>
      permitsApi.update(id, data).then((res) => res.data.data),
    onSuccess: invalidatePermits,
  });

  const submitMutation = useMutation({
    mutationFn: (id: string) =>
      permitsApi.submit(id).then((res) => res.data.data),
    onSuccess: invalidatePermits,
  });

  const approveMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data?: ApprovePermitInput }) =>
      permitsApi.approve(id, data).then((res) => res.data.data),
    onSuccess: invalidatePermits,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => permitsApi.delete(id),
    onSuccess: invalidatePermits,
  });

  const permits: Permit[] = data?.data || [];
  const pagination = data?.pagination || {
    total: permits.length,
    page,
    limit,
    totalPages: 1,
  };

  return {
    projectId,
    showCreate,
    setShowCreate,
    statusFilter,
    setStatusFilter,
    page,
    setPage,
    isLoading,
    isFetching,
    permits,
    pagination,
    createMutation,
    updateMutation,
    submitMutation,
    approveMutation,
    deleteMutation,
  };
}
