import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { rfiKeys } from "@/lib/query-keys";
import { useParams } from "react-router-dom";
import { rfiApi } from "@/lib/api";
import { RFI } from "@pillar/shared";
import { toast } from "sonner";
import type { CreateRfiFormData } from "@/features/rfis/components/CreateRfiModal";

export function useRfis() {
  const { projectId } = useParams<{ projectId: string }>();
  const [filter, setFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery<{ success: boolean; data: RFI[] }>({
    queryKey: rfiKeys.list(projectId!, filter),
    queryFn: () =>
      rfiApi
        .listByProject(projectId!, filter !== "all" ? { status: filter } : {})
        .then((res) => res.data),
    enabled: !!projectId,
  });

  const createMutation = useMutation({
    mutationFn: (newRfi: CreateRfiFormData) =>
      rfiApi
        .create(newRfi as unknown as Record<string, unknown>)
        .then((res) => res.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: rfiKeys.all });
      toast.success("RFI created successfully");
      setIsCreateModalOpen(false);
    },
    onError: (err: unknown) => {
      const msg =
        (
          err as {
            response?: {
              data?: { error?: { message?: string }; message?: string };
            };
          }
        )?.response?.data?.error?.message ||
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ||
        "Failed to create RFI";
      toast.error(msg);
    },
  });

  const rawRfis = data?.data || [];
  const rfis = searchQuery.trim()
    ? rawRfis.filter((rfi) => {
        const q = searchQuery.toLowerCase();
        return (
          rfi.subject.toLowerCase().includes(q) ||
          rfi.rfiNumber.toLowerCase().includes(q) ||
          rfi.question.toLowerCase().includes(q)
        );
      })
    : rawRfis;

  return {
    projectId,
    filter,
    setFilter,
    searchQuery,
    setSearchQuery,
    isLoading,
    rfis,
    isCreateModalOpen,
    setIsCreateModalOpen,
    createMutation,
  };
}

export const getStatusColor = (status: string) => {
  switch (status) {
    case "open":
    case "under_review":
      return "text-[#6B8EC4] bg-[#6B8EC4]/10 border-[#6B8EC4]/20";
    case "answered":
    case "closed":
      return "text-[#4A9079] bg-[#4A9079]/10 border-[#4A9079]/20";
    case "draft":
      return "text-[#4A5568] bg-[#111111] border-[#2A2A2A]";
    case "void":
      return "text-[#9E534F] bg-[#9E534F]/10 border-[#9E534F]/20";
    default:
      return "text-gray-400 bg-gray-900 border-gray-800";
  }
};
