import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { checkRunsApi } from "@/lib/api";
import { financeKeys } from "@/lib/query-keys";

export function useCheckRuns() {
  const queryClient = useQueryClient();

  const { data: runs, isLoading } = useQuery({
    queryKey: financeKeys.checkRuns(),
    queryFn: checkRunsApi.getRuns,
  });

  const { data: pendingPayables } = useQuery({
    queryKey: financeKeys.pendingPayables(),
    queryFn: checkRunsApi.getPendingPayables,
  });

  const createRunMutation = useMutation({
    mutationFn: checkRunsApi.createRun,
    onSuccess: async (newRun) => {
      if (pendingPayables?.data && pendingPayables.data.length > 0) {
        const item = pendingPayables.data[0] as unknown as {
          payeeType: "subcontractor" | "vendor" | "worker";
          payeeId: string;
          payeeName: string;
          amount: number;
          description: string;
          sourceType: string;
          sourceId: string;
        };
        await checkRunsApi.addItem(newRun.data.id, {
          payeeType: item.payeeType,
          payeeId: item.payeeId,
          payeeName: item.payeeName,
          amount: item.amount,
          description: item.description,
          sourceType: item.sourceType,
          sourceId: item.sourceId,
        });
      }
      queryClient.invalidateQueries({ queryKey: financeKeys.checkRuns() });
    },
  });

  const approveMutation = useMutation({
    mutationFn: checkRunsApi.approveRun,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["check-runs"] }),
  });

  const processMutation = useMutation({
    mutationFn: checkRunsApi.processRun,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["check-runs"] }),
  });

  const handleCreateRun = () => {
    createRunMutation.mutate({
      title: `AP Run - ${new Date().toLocaleDateString()}`,
      runDate: new Date().toISOString(),
      paymentMethod: "check",
    });
  };

  return {
    pendingPayables,
    runs,
    isLoading,
    createRunMutation,
    approveMutation,
    processMutation,
    handleCreateRun,
  };
}
