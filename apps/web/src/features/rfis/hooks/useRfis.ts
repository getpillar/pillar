import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { rfiKeys } from "@/lib/query-keys";
import { useParams } from "react-router-dom";
import { rfiApi } from "@/lib/api";
import { RFI } from "@pillar/shared";

export function useRfis() {
  const { projectId } = useParams<{ projectId: string }>();
  const [filter, setFilter] = useState("all");

  const { data, isLoading } = useQuery<{ success: boolean; data: RFI[] }>({
    queryKey: rfiKeys.list(projectId!, filter),
    queryFn: () =>
      rfiApi
        .listByProject(projectId!, filter !== "all" ? { status: filter } : {})
        .then((res) => res.data),
    enabled: !!projectId,
  });

  const rfis = data?.data || [];

  return {
    projectId,
    filter,
    setFilter,
    isLoading,
    rfis,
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
