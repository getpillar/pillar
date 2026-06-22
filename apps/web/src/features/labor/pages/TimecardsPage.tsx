import React, { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { PageHeader, LoadingSpinner } from "@/components/ui";
import { timecardApi } from "@/lib/api/timecards.api";
import { workerApi } from "@/lib/api/labor.api";
import { api } from "@/lib/api/core";
import { ClockButton } from "../components/ClockButton";
import { GeofenceMap } from "../components/GeofenceMap";
import { format } from "date-fns";

export const TimecardsPage: React.FC = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();

  // In a real app, the workerId might come from user context if they are a worker,
  // or they select it if they are a foreman punching for someone else.
  // For this milestone, we'll fetch workers and let them pick one to simulate.
  const [selectedWorkerId, setSelectedWorkerId] = useState<string>("");

  const { data: project, isLoading: isLoadingProject } = useQuery({
    queryKey: ["project", projectId],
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
    queryKey: ["workers"],
    queryFn: () => workerApi.getWorkers(),
  });

  const { data: timecards, isLoading: isLoadingCards } = useQuery({
    queryKey: ["timecards", projectId],
    queryFn: () => timecardApi.getProjectTimecards(projectId!),
    enabled: !!projectId,
  });

  const clockInMutation = useMutation({
    mutationFn: timecardApi.clockIn,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["timecards", projectId] }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    onError: (err: any) =>
      alert(err.response?.data?.error?.message || "Failed to clock in"),
  });

  const clockOutMutation = useMutation({
    mutationFn: timecardApi.clockOut,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["timecards", projectId] }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    onError: (err: any) =>
      alert(err.response?.data?.error?.message || "Failed to clock out"),
  });

  if (isLoadingProject || isLoadingCards)
    return (
      <div className="p-8">
        <LoadingSpinner />
      </div>
    );
  if (!project) return <div className="text-white">Project not found</div>;

  // Find active entry for selected worker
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

  // Provide fallback coords if project lacks them
  const pLat = project.latitude || 40.7128;
  const pLng = project.longitude || -74.006;
  const pRad = (project as { geofenceRadius?: number }).geofenceRadius || 150;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Geofenced Timecards"
        description="Clock in and out using GPS verification."
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-1 space-y-6">
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg p-6 space-y-4">
            <h3 className="text-lg font-semibold text-white">Time Clock</h3>
            <div>
              <label className="block text-sm text-gray-400 mb-2">
                Simulate Worker
              </label>
              <select
                className="w-full bg-[#1A1A1A] border border-[#333] text-white px-3 py-2 rounded focus:outline-none focus:border-[#A68B5B]"
                value={selectedWorkerId}
                onChange={(e) => setSelectedWorkerId(e.target.value)}
              >
                <option value="">-- Select Worker --</option>
                {workers?.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="pt-4 flex justify-center">
              <ClockButton
                type={isClockedIn ? "out" : "in"}
                projectLat={pLat}
                projectLng={pLng}
                radiusMeters={pRad}
                isClockedIn={isClockedIn}
                isLoading={
                  clockInMutation.isPending || clockOutMutation.isPending
                }
                onClockEvent={handleClockEvent}
              />
            </div>

            {activeEntry && (
              <div className="text-center text-sm text-green-400 mt-2">
                Clocked in at{" "}
                {new Date(activeEntry.clockInAt).toLocaleTimeString()}
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-2">
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg p-2 h-full min-h-[400px]">
            <GeofenceMap
              projectLat={pLat}
              projectLng={pLng}
              radiusMeters={pRad}
              projectName={project.name}
            />
          </div>
        </div>
      </div>

      <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg overflow-hidden">
        <div className="p-4 border-b border-[#1A1A1A]">
          <h3 className="text-lg font-semibold text-white">Recent Timecards</h3>
        </div>
        <table className="w-full text-left border-collapse">
          <thead>
            <tr>
              <th className="border-b border-[#1A1A1A] py-3 px-4 text-xs font-medium text-gray-400 uppercase">
                Worker
              </th>
              <th className="border-b border-[#1A1A1A] py-3 px-4 text-xs font-medium text-gray-400 uppercase">
                Date
              </th>
              <th className="border-b border-[#1A1A1A] py-3 px-4 text-xs font-medium text-gray-400 uppercase">
                Total Hrs
              </th>
              <th className="border-b border-[#1A1A1A] py-3 px-4 text-xs font-medium text-gray-400 uppercase">
                Status
              </th>
              <th className="border-b border-[#1A1A1A] py-3 px-4 text-xs font-medium text-gray-400 uppercase">
                Entries
              </th>
            </tr>
          </thead>
          <tbody>
            {timecards?.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-gray-500">
                  No timecards found.
                </td>
              </tr>
            ) : (
              timecards?.map((tc) => (
                <tr
                  key={tc.id}
                  className="border-b border-[#1A1A1A] hover:bg-[#111]"
                >
                  <td className="py-3 px-4 text-sm text-white">
                    {tc.worker?.name || tc.workerId}
                  </td>
                  <td className="py-3 px-4 text-sm text-gray-300">
                    {new Date(tc.cardDate).toLocaleDateString()}
                  </td>
                  <td className="py-3 px-4 text-sm font-medium text-[#A68B5B]">
                    {tc.totalHours}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
                        tc.status === "approved"
                          ? "bg-green-500/10 text-green-400"
                          : tc.status === "rejected"
                            ? "bg-red-500/10 text-red-400"
                            : "bg-yellow-500/10 text-yellow-400"
                      }`}
                    >
                      {tc.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-sm text-gray-400">
                    {tc.entries?.length || 0} punches
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
