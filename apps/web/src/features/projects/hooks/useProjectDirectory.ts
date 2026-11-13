import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { projectKeys } from "@/lib/query-keys";
import type { CreateProjectContactInput } from "@pillar/shared";

export interface Contact {
  id: string;
  type: "project_contact" | "subcontractor" | "team_member";
  name: string;
  company: string | null;
  role: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  isPrimary: boolean;
  notes: string | null;
}

export function useProjectDirectory() {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<
    "all" | "project_contact" | "subcontractor" | "team_member"
  >("all");
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  const [formData, setFormData] = useState({
    type: "project_contact",
    name: "",
    company: "",
    role: "",
    email: "",
    phone: "",
    address: "",
    notes: "",
  });

  const { data, isLoading, isError, error } = useQuery({
    queryKey: projectKeys.directory(projectId!),
    queryFn: () => api.get(`/directory/projects/${projectId}`),
    enabled: !!projectId,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/directory/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: projectKeys.directory(projectId!),
      });
    },
  });

  const createMutation = useMutation({
    mutationFn: (newContact: CreateProjectContactInput) =>
      api.post("/directory", {
        ...newContact,
        projectId: newContact.projectId || projectId,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: projectKeys.directory(projectId!),
      });
      setIsAddModalOpen(false);
      setFormData({
        type: "project_contact",
        name: "",
        company: "",
        role: "",
        email: "",
        phone: "",
        address: "",
        notes: "",
      });
    },
  });

  const rawContacts = data?.data?.data ?? data?.data;
  const contacts: Contact[] = Array.isArray(rawContacts) ? rawContacts : [];

  const filteredContacts = contacts.filter((c) => {
    const matchesSearch =
      (c.name?.toLowerCase() || "").includes(search.toLowerCase()) ||
      (c.company?.toLowerCase() || "").includes(search.toLowerCase()) ||
      (c.role?.toLowerCase() || "").includes(search.toLowerCase());
    const matchesFilter = filter === "all" || c.type === filter;
    return matchesSearch && matchesFilter;
  });

  return {
    projectId,
    search,
    setSearch,
    filter,
    setFilter,
    isAddModalOpen,
    setIsAddModalOpen,
    formData,
    setFormData,
    isLoading,
    isError,
    error,
    filteredContacts,
    contactsTotal: contacts.length,
    deleteMutation,
    createMutation,
  };
}
