import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { projectsApi } from "@/lib/api";
import { projectKeys } from "@/lib/query-keys";
import { toast } from "sonner";
import type { AxiosError } from "axios";
import type { CreateProjectInput } from "@pillar/shared";

export function useProjectsList() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "map">("grid");
  const [showCreate, setShowCreate] = useState(
    searchParams.get("create") === "true",
  );
  const queryClient = useQueryClient();

  useEffect(() => {
    if (searchParams.get("create") === "true") {
      setShowCreate(true);
      searchParams.delete("create");
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const { data, isLoading } = useQuery({
    queryKey: projectKeys.list(search),
    queryFn: () => projectsApi.list({ search }),
  });

  const createMutation = useMutation({
    mutationFn: (data: CreateProjectInput) => projectsApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: projectKeys.all });
      toast.success("Project created successfully", {
        description: "The new project has been added to your portfolio.",
      });
      setShowCreate(false);
    },
    onError: (error: AxiosError<{ message?: string }>) => {
      toast.error("Failed to create project", {
        description: error?.response?.data?.message || "Please try again.",
      });
    },
  });

  const projects = data?.data?.data?.items || [];

  return {
    projects,
    isLoading,
    search,
    setSearch,
    viewMode,
    setViewMode,
    showCreate,
    setShowCreate,
    createMutation,
  };
}
