import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { permitKeys } from "@/lib/query-keys";
import type { CreatePermitInput } from "@pillar/shared";

export function usePermits() {
  const { projectId } = useParams<{ projectId: string }>();
  const [showCreate, setShowCreate] = useState(false);
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: permitKeys.list(projectId),
    queryFn: () => api.get(`/permits/projects/${projectId}`),
    enabled: !!projectId,
  });

  const createMutation = useMutation({
    mutationFn: (data: CreatePermitInput) =>
      api.post("/permits", { ...data, projectId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: permitKeys.all });
      setShowCreate(false);
    },
  });

  const permits = data?.data?.data || [];

  return {
    projectId,
    showCreate,
    setShowCreate,
    isLoading,
    permits,
    createMutation,
  };
}
