import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { CreatePaymentApplication } from "@pillar/shared";
import { PaymentApplicationAPI } from "@/lib/api";
import { financeKeys } from "@/lib/query-keys";

export function usePaymentApplications() {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();

  const [isCreating, setIsCreating] = useState(false);

  const { data: appsData, isLoading } = useQuery({
    queryKey: financeKeys.paymentApplications(projectId!),
    queryFn: () => PaymentApplicationAPI.getForProject(projectId!),
    enabled: !!projectId,
  });

  const createMutation = useMutation({
    mutationFn: (data: CreatePaymentApplication) =>
      PaymentApplicationAPI.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: financeKeys.paymentApplications(projectId!),
      });
      setIsCreating(false);
    },
  });

  const updateStatusMutation = useMutation({
    mutationFn: ({
      id,
      status,
    }: {
      id: string;
      status: "draft" | "submitted" | "approved" | "paid";
    }) => PaymentApplicationAPI.updateStatus(id, { status }),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: financeKeys.paymentApplications(projectId!),
      });
    },
  });

  const applications = appsData?.data || [];

  return {
    projectId,
    isCreating,
    setIsCreating,
    isLoading,
    applications,
    createMutation,
    updateStatusMutation,
  };
}
