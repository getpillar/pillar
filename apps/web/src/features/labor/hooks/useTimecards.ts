import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { laborKeys, projectKeys } from "@/lib/query-keys";
import { timecardApi } from "@/lib/api/timecards.api";
import { workerApi } from "@/lib/api/labor.api";
import { api } from "@/lib/api/core";

export function useTimecards() {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();

  const [selectedWorkerId, setSelectedWorkerId] = useState<string>("");

  const { data: project, isLoading: isLoadingProject } = useQuery({
    queryKey: projectKeys.detail(projectId!),
    queryFn: async () => {
      const res = await api.get<{
        data: {
          latitude?: number;
          longitude?: number;
          name: string;
          geofenceRadius?: number;
        };
      }>(`/projects/${projectId}`);
      return res.data.data;
    },
    enabled: !!projectId,
  });

  const { data: workers } = useQuery({
    queryKey: laborKeys.workersList(),
    queryFn: () => workerApi.getWorkers(),
  });

  const { data: timecards, isLoading: isLoadingCards } = useQuery({
    queryKey: laborKeys.timecards(projectId!),
    queryFn: () => timecardApi.getProjectTimecards(projectId!),
    enabled: !!projectId,
  });

  const clockInMutation = useMutation({
    mutationFn: timecardApi.clockIn,
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: laborKeys.timecards(projectId!),
      }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    onError: (err: any) =>
      alert(err.response?.data?.error?.message || "Failed to clock in"),
  });

  const clockOutMutation = useMutation({
    mutationFn: timecardApi.clockOut,
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: laborKeys.timecards(projectId!),
      }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    onError: (err: any) =>
      alert(err.response?.data?.error?.message || "Failed to clock out"),
  });

  const activeTimecard = timecards?.find(
    (tc) =>
      tc.workerId === selectedWorkerId &&
      new Date(tc.cardDate).toISOString().split("T")[0] ===
        format(new Date(), "yyyy-MM-dd"),
  );

  const activeEntry = activeTimecard?.entries?.find((e) => !e.clockOutAt);
  const isClockedIn = !!activeEntry;

  const handleClockEvent = (lat: number, lng: number, accuracy: number) => {
    if (!selectedWorkerId) {
      alert("Please select a worker first.");
      return;
    }

    if (!isClockedIn) {
      clockInMutation.mutate({
        workerId: selectedWorkerId,
        projectId: projectId!,
        latitude: lat,
        longitude: lng,
        accuracy,
        entryType: "regular",
      });
    } else {
      clockOutMutation.mutate({
        entryId: activeEntry!.id,
        data: {
          latitude: lat,
          longitude: lng,
          accuracy,
        },
      });
    }
  };

  return {
    projectId,
    selectedWorkerId,
    setSelectedWorkerId,
    project,
    isLoadingProject,
    workers,
    timecards,
    isLoadingCards,
    clockInMutation,
    clockOutMutation,
    activeTimecard,
    activeEntry,
    isClockedIn,
    handleClockEvent,
  };
}
