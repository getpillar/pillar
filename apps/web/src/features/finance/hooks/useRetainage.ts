import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { retainageApi } from "@/lib/api";
import { financeKeys } from "@/lib/query-keys";
import type {
  RequestRetainageReleasePayload,
  RetainageRecordDTO,
} from "@pillar/shared";
import { toast } from "sonner";

export function useRetainage() {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();

  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);
  const [isReleaseModalOpen, setIsReleaseModalOpen] = useState(false);
  const [releasingRecord, setReleasingRecord] =
    useState<RetainageRecordDTO | null>(null);

  const { data: summary, isLoading: loadingSummary } = useQuery({
    queryKey: financeKeys.retainageSummary(projectId!),
    queryFn: () => retainageApi.getProjectSummary(projectId!),
    enabled: !!projectId,
  });

  const { data: records, isLoading: loadingRecords } = useQuery({
    queryKey: financeKeys.retainageRecords(projectId!),
    queryFn: () => retainageApi.getProjectRecords(projectId!),
    enabled: !!projectId,
  });

  const { data: agingReport, isLoading: loadingAging } = useQuery({
    queryKey: ["retainage-aging", projectId],
    queryFn: () => retainageApi.getAgingReport(projectId),
  });

  const approveReleaseMutation = useMutation({
    mutationFn: ({
      releaseId,
      bypassConditions,
    }: {
      releaseId: string;
      bypassConditions?: boolean;
    }) => retainageApi.approveRelease(releaseId, bypassConditions),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: financeKeys.retainageRecords(projectId!),
      });
      queryClient.invalidateQueries({
        queryKey: financeKeys.retainageSummary(projectId!),
      });
      queryClient.invalidateQueries({
        queryKey: ["retainage-aging", projectId],
      });
      toast.success("Retainage release approved successfully");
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
        "Failed to approve retainage release";
      toast.error(msg);
    },
  });

  const requestReleaseMutation = useMutation({
    mutationFn: ({
      recordId,
      payload,
    }: {
      recordId: string;
      payload: RequestRetainageReleasePayload;
    }) => retainageApi.requestRelease(recordId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: financeKeys.retainageRecords(projectId!),
      });
      queryClient.invalidateQueries({
        queryKey: financeKeys.retainageSummary(projectId!),
      });
      queryClient.invalidateQueries({
        queryKey: ["retainage-aging", projectId],
      });
      toast.success("Retainage release requested successfully");
      setIsReleaseModalOpen(false);
      setReleasingRecord(null);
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
        "Failed to request retainage release";
      toast.error(msg);
    },
  });

  const handleOpenReleaseModal = (record: RetainageRecordDTO) => {
    setReleasingRecord(record);
    setIsReleaseModalOpen(true);
  };

  return {
    projectId,
    selectedRecordId,
    setSelectedRecordId,
    summary,
    loadingSummary,
    records,
    loadingRecords,
    agingReport,
    loadingAging,
    approveReleaseMutation,
    requestReleaseMutation,
    isReleaseModalOpen,
    setIsReleaseModalOpen,
    releasingRecord,
    handleOpenReleaseModal,
  };
}
