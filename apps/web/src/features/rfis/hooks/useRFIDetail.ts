import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { rfiKeys } from "@/lib/query-keys";
import { useParams } from "react-router-dom";
import { rfiApi } from "@/lib/api";
import { useAuthStore } from "@/features/auth";

export function useRFIDetail() {
  const { projectId, rfiId } = useParams<{
    projectId: string;
    rfiId: string;
  }>();
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const [newResponse, setNewResponse] = useState("");
  const [isOfficial, setIsOfficial] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: rfiKeys.detail(rfiId!),
    queryFn: () => rfiApi.get(rfiId!).then((res) => res.data),
    enabled: !!rfiId,
  });

  const respondMutation = useMutation({
    mutationFn: (data: { response: string; isOfficial: boolean }) =>
      rfiApi.respond(rfiId!, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: rfiKeys.detail(rfiId!) });
      setNewResponse("");
      setIsOfficial(false);
    },
  });

  const uploadAttachmentMutation = useMutation({
    mutationFn: ({ file, description }: { file: File; description?: string }) =>
      rfiApi.uploadAttachment(rfiId!, file, description),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: rfiKeys.detail(rfiId!) });
    },
  });

  const deleteAttachmentMutation = useMutation({
    mutationFn: (attachmentId: string) =>
      rfiApi.deleteAttachment(rfiId!, attachmentId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: rfiKeys.detail(rfiId!) });
    },
  });

  const rfi = data?.data;

  const getStatusStyle = (status: string) => {
    switch (status) {
      case "open":
      case "under_review":
        return "text-[#6B8EC4] border-[#6B8EC4]/20 bg-[#6B8EC4]/10";
      case "answered":
      case "closed":
        return "text-[#4A9079] border-[#4A9079]/20 bg-[#4A9079]/10";
      case "void":
        return "text-[#9E534F] border-[#9E534F]/20 bg-[#9E534F]/10";
      default:
        return "text-[#4A5568] border-[#2A2A2A] bg-[#111111]";
    }
  };

  return {
    projectId,
    rfiId,
    user,
    newResponse,
    setNewResponse,
    isOfficial,
    setIsOfficial,
    isLoading,
    rfi,
    respondMutation,
    uploadAttachmentMutation,
    deleteAttachmentMutation,
    getStatusStyle,
  };
}
