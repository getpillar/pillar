import { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useBreadcrumbStore } from "@/stores/useBreadcrumbStore";
import { clientPortalApi, projectUpdatesApi, projectsApi } from "@/lib/api";
import { projectKeys } from "@/lib/query-keys";
import { toast } from "sonner";
import type { AxiosError } from "axios";
import type { CreateProjectUpdateInput } from "@pillar/shared";

interface ClientPortalResponse {
  accessToken: string;
  portalUrl: string;
}

export function useProjectDetail() {
  const { id } = useParams<{ id: string }>();
  const [showUpdateForm, setShowUpdateForm] = useState(false);
  const [portalLink, setPortalLink] = useState<string | null>(null);
  const [portalLinkCopied, setPortalLinkCopied] = useState(false);
  const queryClient = useQueryClient();

  const { data, isLoading, error } = useQuery({
    queryKey: projectKeys.detail(id!),
    queryFn: () => projectsApi.get(id!),
    enabled: !!id,
  });

  const setEntityName = useBreadcrumbStore((state) => state.setEntityName);

  useEffect(() => {
    if (data?.data?.data?.name && id) {
      setEntityName(id, data.data.data.name);
    }
  }, [data, id, setEntityName]);

  const healthQuery = useQuery({
    queryKey: projectKeys.health(id!),
    queryFn: () => projectsApi.getHealth(id!),
    enabled: !!id,
  });

  const updatesQuery = useQuery({
    queryKey: projectKeys.updates(id!),
    queryFn: () => projectUpdatesApi.list(id!),
    enabled: !!id,
  });

  const createUpdateMutation = useMutation({
    mutationFn: (updateData: CreateProjectUpdateInput) =>
      projectUpdatesApi.create(id!, updateData),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: projectKeys.updates(id!) });
      toast.success("Project update posted", {
        description: "Your team has been notified.",
      });
      setShowUpdateForm(false);
    },
    onError: (err: AxiosError<{ message?: string }>) => {
      toast.error("Failed to post update", {
        description: err?.response?.data?.message || "Please try again.",
      });
    },
  });

  const enablePortalMutation = useMutation({
    mutationFn: async (): Promise<ClientPortalResponse> => {
      const response = await clientPortalApi.enable(id!);
      return response.data.data;
    },
    onSuccess: (response: ClientPortalResponse) => {
      queryClient.invalidateQueries({ queryKey: projectKeys.detail(id!) });
      setPortalLink(response.portalUrl);
      setPortalLinkCopied(false);
      toast.success("Client portal enabled", {
        description: "A secure link has been generated.",
      });
    },
    onError: (err: AxiosError<{ message?: string }>) => {
      toast.error("Failed to enable portal", {
        description: err?.response?.data?.message || "Please try again.",
      });
    },
  });

  const regeneratePortalMutation = useMutation({
    mutationFn: async (): Promise<ClientPortalResponse> => {
      const response = await clientPortalApi.regenerate(id!);
      return response.data.data;
    },
    onSuccess: (response: ClientPortalResponse) => {
      queryClient.invalidateQueries({ queryKey: projectKeys.detail(id!) });
      setPortalLink(response.portalUrl);
      setPortalLinkCopied(false);
    },
  });

  const disablePortalMutation = useMutation({
    mutationFn: () => clientPortalApi.disable(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: projectKeys.detail(id!) });
      setPortalLink(null);
      setPortalLinkCopied(false);
    },
  });

  const project = data?.data?.data;

  return {
    id,
    project,
    isLoading,
    error,
    showUpdateForm,
    setShowUpdateForm,
    portalLink,
    setPortalLink,
    portalLinkCopied,
    setPortalLinkCopied,
    healthQuery,
    updatesQuery,
    createUpdateMutation,
    enablePortalMutation,
    regeneratePortalMutation,
    disablePortalMutation,
  };
}
