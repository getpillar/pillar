import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { perDiemApi } from "@/lib/api";
import { financeKeys } from "@/lib/query-keys";

export function usePerDiem() {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();
  const [zipCode, setZipCode] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const activeProjectId = projectId || "00000000-0000-0000-0000-000000000000";

  const { data: records, isLoading: recordsLoading } = useQuery({
    queryKey: financeKeys.perDiem(activeProjectId!),
    queryFn: () => perDiemApi.getRecords(activeProjectId),
  });

  const calculateMutation = useMutation({
    mutationFn: perDiemApi.calculate,
  });

  const createMutation = useMutation({
    mutationFn: perDiemApi.createRecord,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: financeKeys.perDiem(activeProjectId!),
      });
      calculateMutation.reset();
    },
  });

  const approveMutation = useMutation({
    mutationFn: perDiemApi.approveRecord,
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: financeKeys.perDiem(activeProjectId!),
      }),
  });

  const handleCalculate = (e: React.FormEvent) => {
    e.preventDefault();
    calculateMutation.mutate({
      jobSiteZip: zipCode,
      startDate,
      endDate,
    });
  };

  const handleCreate = () => {
    createMutation.mutate({
      projectId: activeProjectId,
      workerId: "00000000-0000-0000-0000-000000000001",
      startDate,
      endDate,
      jobSiteZip: zipCode,
    });
  };

  return {
    projectId: activeProjectId,
    zipCode,
    setZipCode,
    startDate,
    setStartDate,
    endDate,
    setEndDate,
    records,
    recordsLoading,
    calculateMutation,
    createMutation,
    approveMutation,
    handleCalculate,
    handleCreate,
  };
}
