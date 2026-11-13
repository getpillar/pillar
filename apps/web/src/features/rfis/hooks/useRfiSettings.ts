import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { AxiosError } from "axios";
import { rfiKeys, projectKeys } from "@/lib/query-keys";
import { useParams } from "react-router-dom";
import { rfiApi, api } from "@/lib/api";

export interface RoutingRule {
  id: string;
  projectId: string;
  specSection: string;
  assigneeId: string;
  defaultBallInCourt: string;
  assignee?: { id: string; name: string; email: string };
}

export interface Contact {
  id: string;
  type: string;
  name: string;
  role: string;
}

export function useRfiSettings() {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [isAdding, setIsAdding] = useState(false);

  // Form State
  const [newSpecSection, setNewSpecSection] = useState("");
  const [newAssigneeId, setNewAssigneeId] = useState("");
  const [newBallInCourt, setNewBallInCourt] = useState("architect");
  const [error, setError] = useState<string | null>(null);

  const { data: rulesData, isLoading: isLoadingRules } = useQuery<{
    data: RoutingRule[];
  }>({
    queryKey: rfiKeys.routingRules(projectId!),
    queryFn: () => rfiApi.getRoutingRules(projectId!).then((res) => res.data),
    enabled: !!projectId,
  });

  const { data: contactsData } = useQuery({
    queryKey: projectKeys.directory(projectId!),
    queryFn: () =>
      api.get(`/directory/projects/${projectId}`).then((res) => res.data),
    enabled: !!projectId,
  });

  const createMutation = useMutation({
    mutationFn: (data: {
      specSection: string;
      assigneeId: string;
      defaultBallInCourt: string;
    }) => rfiApi.createRoutingRule(projectId!, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: rfiKeys.routingRules(projectId!),
      });
      setIsAdding(false);
      setNewSpecSection("");
      setNewAssigneeId("");
      setError(null);
    },
    onError: (err: AxiosError<{ error?: string }>) => {
      setError(err.response?.data?.error || "Failed to create rule");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (ruleId: string) =>
      rfiApi.deleteRoutingRule(projectId!, ruleId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: rfiKeys.routingRules(projectId!),
      });
    },
  });

  const rules = rulesData?.data || [];
  // Filter for team members or anyone that can be assigned (we'll just use all for flexibility, or filter by team_member)
  const rawContacts = contactsData?.data?.data ?? contactsData?.data;
  const contacts: Contact[] = Array.isArray(rawContacts) ? rawContacts : [];
  const assignableUsers = contacts.filter(
    (c) => c.type === "team_member" || c.type === "project_contact",
  );

  const filteredRules = rules.filter(
    (r) =>
      r.specSection.toLowerCase().includes(search.toLowerCase()) ||
      r.assignee?.name?.toLowerCase().includes(search.toLowerCase()),
  );

  const handleCreate = () => {
    if (!newSpecSection || !newAssigneeId) {
      setError("Spec Section and Assignee are required.");
      return;
    }
    createMutation.mutate({
      specSection: newSpecSection,
      assigneeId: newAssigneeId,
      defaultBallInCourt: newBallInCourt,
    });
  };

  return {
    projectId,
    search,
    setSearch,
    isAdding,
    setIsAdding,
    newSpecSection,
    setNewSpecSection,
    newAssigneeId,
    setNewAssigneeId,
    newBallInCourt,
    setNewBallInCourt,
    error,
    setError,
    isLoadingRules,
    assignableUsers,
    filteredRules,
    createMutation,
    deleteMutation,
    handleCreate,
  };
}
