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

  const payMutation = useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: import("@pillar/shared").PayPaymentApplication;
    }) => PaymentApplicationAPI.pay(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: financeKeys.paymentApplications(projectId!),
      });
    },
  });

  const rawData = appsData?.data;
  const applications = Array.isArray(rawData)
    ? rawData
    : Array.isArray(
          (rawData as { data?: import("@pillar/shared").PaymentApplication[] })
            ?.data,
        )
      ? (rawData as { data: import("@pillar/shared").PaymentApplication[] })
          .data
      : [];

  const pagination =
    rawData && typeof rawData === "object" && "pagination" in rawData
      ? (
          rawData as {
            pagination: {
              total: number;
              page: number;
              limit: number;
              totalPages: number;
            };
          }
        ).pagination
      : null;

  return {
    projectId,
    isCreating,
    setIsCreating,
    isLoading,
    applications,
    pagination,
    createMutation,
    updateStatusMutation,
    payMutation,
  };
}
