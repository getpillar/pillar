import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { subcontractorKeys } from "@/lib/query-keys";

export function sanitizeFormData(
  raw: Record<string, unknown>,
): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (value !== "" && value !== null && value !== undefined) {
      // eslint-disable-next-line security/detect-object-injection
      clean[key] = value;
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
    mutationFn: (data: Record<string, unknown>) =>
      api.post("/subcontractors", data),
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
