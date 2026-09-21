import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { checkRunsApi } from "@/lib/api";
import { financeKeys } from "@/lib/query-keys";
import type {
  CheckRunDTO,
  PendingPayable,
  PaymentMethod,
} from "@pillar/shared";
import { toast } from "sonner";

export interface CreateCheckRunParams {
  title: string;
  runDate: string;
  paymentMethod?: PaymentMethod;
  bankAccount?: string;
  notes?: string;
  selectedPayables?: PendingPayable[];
}

export function useCheckRuns() {
  const queryClient = useQueryClient();

  const [selectedPayableIds, setSelectedPayableIds] = useState<string[]>([]);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);

  const { data: runs, isLoading } = useQuery({
    queryKey: financeKeys.checkRuns(),
    queryFn: checkRunsApi.getRuns,
  });

  const { data: pendingPayables } = useQuery({
    queryKey: financeKeys.pendingPayables(),
    queryFn: checkRunsApi.getPendingPayables,
  });

  const activeDraftRun = runs?.data?.find(
    (run: CheckRunDTO) => run.status === "draft",
  );

  const toggleSelectPayable = (sourceId: string) => {
    setSelectedPayableIds((prev) =>
      prev.includes(sourceId)
        ? prev.filter((id) => id !== sourceId)
        : [...prev, sourceId],
    );
  };

  const toggleSelectAllPayables = (allPayables: PendingPayable[]) => {
    if (selectedPayableIds.length === allPayables.length) {
      setSelectedPayableIds([]);
    } else {
      setSelectedPayableIds(allPayables.map((p) => p.sourceId));
    }
  };

  const clearPayableSelection = () => {
    setSelectedPayableIds([]);
  };

  const isPayableSelected = (sourceId: string) =>
    selectedPayableIds.includes(sourceId);

  const createRunMutation = useMutation({
    mutationFn: async ({
      title,
      runDate,
      paymentMethod = "check",
      bankAccount,
      notes,
      selectedPayables = [],
    }: CreateCheckRunParams) => {
      // 1. Create the check run
      const newRun = await checkRunsApi.createRun({
        title,
        runDate,
        paymentMethod,
        bankAccount,
        notes,
      });

      // 2. Add each selected payable sequentially
      for (const item of selectedPayables) {
        await checkRunsApi.addItem(newRun.data.id, {
          payeeType: item.payeeType,
          payeeId: item.payeeId,
          payeeName: item.payeeName,
          amount: item.amount,
          description: item.description,
          sourceType: item.sourceType,
          sourceId: item.sourceId,
          invoiceNumbers: item.invoiceNumbers,
        });
      }

      return newRun.data;
    },
    onSuccess: (newRun, variables) => {
      queryClient.invalidateQueries({ queryKey: financeKeys.checkRuns() });
      queryClient.invalidateQueries({
        queryKey: financeKeys.pendingPayables(),
      });
      setSelectedPayableIds([]);
      setIsCreateModalOpen(false);

      const count = variables.selectedPayables?.length || 0;
      toast.success(
        count > 0
          ? `Check run ${newRun.runNumber} created with ${count} item${count === 1 ? "" : "s"}.`
          : `Check run ${newRun.runNumber} created successfully.`,
      );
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
        "Failed to create check run.";
      toast.error(msg);
    },
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => checkRunsApi.approveRun(id),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: financeKeys.checkRuns() });
      toast.success(`Check run ${res.data.runNumber} approved successfully.`);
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
        "Failed to approve check run.";
      toast.error(msg);
    },
  });

  const processMutation = useMutation({
    mutationFn: (id: string) => checkRunsApi.processRun(id),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: financeKeys.checkRuns() });
      toast.success(
        `Check run ${res.data.runNumber} processed. Ready for printing.`,
      );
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
        "Failed to process check run.";
      toast.error(msg);
    },
  });

  const handleOpenCreateModal = (preselectedPayables?: PendingPayable[]) => {
    if (preselectedPayables && preselectedPayables.length > 0) {
      setSelectedPayableIds(preselectedPayables.map((p) => p.sourceId));
    }
    setIsCreateModalOpen(true);
  };

  const handleCreateRun = (params?: Partial<CreateCheckRunParams>) => {
    const payables =
      params?.selectedPayables ??
      pendingPayables?.data?.filter((p) =>
        selectedPayableIds.includes(p.sourceId),
      ) ??
      [];

    return createRunMutation.mutateAsync({
      title:
        params?.title ||
        `AP Run - ${new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`,
      runDate: params?.runDate || new Date().toISOString(),
      paymentMethod: params?.paymentMethod || "check",
      bankAccount: params?.bankAccount,
      notes: params?.notes,
      selectedPayables: payables,
    });
  };

  return {
    pendingPayables,
    runs,
    isLoading,
    activeDraftRun,
    selectedPayableIds,
    setSelectedPayableIds,
    toggleSelectPayable,
    toggleSelectAllPayables,
    clearPayableSelection,
    isPayableSelected,
    isCreateModalOpen,
    setIsCreateModalOpen,
    handleOpenCreateModal,
    createRunMutation,
    approveMutation,
    processMutation,
    handleCreateRun,
  };
}
