import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { subcontractorKeys } from "@/lib/query-keys";
import type { CreateSubcontractorInput } from "@pillar/shared";

export function sanitizeFormData<T extends Record<string, unknown>>(
  raw: T,
): Partial<T> {
  const clean: Partial<T> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (value !== "" && value !== null && value !== undefined) {
      // eslint-disable-next-line security/detect-object-injection
      clean[key as keyof T] = value as T[keyof T];
    }
  }
  return clean;
}

export function useSubcontractors() {
  const [search, setSearch] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: subcontractorKeys.list(search),
    queryFn: () => api.get("/subcontractors", { params: { search } }),
  });

  const { data: expiringData } = useQuery({
    queryKey: subcontractorKeys.expiring(),
    queryFn: () => api.get("/subcontractors/compliance/expiring"),
  });

  const createMutation = useMutation({
    mutationFn: (data: CreateSubcontractorInput) =>
      api.post("/subcontractors", sanitizeFormData(data)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: subcontractorKeys.all });
      setShowCreate(false);
    },
  });

  const subcontractors = data?.data?.data?.items || [];
  const expiring = expiringData?.data?.data || { insurance: [], license: [] };

  return {
    search,
    setSearch,
    showCreate,
    setShowCreate,
    isLoading,
    subcontractors,
    expiring,
    createMutation,
  };
}
