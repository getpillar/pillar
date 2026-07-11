import React from "react";
import { PageHeader, LoadingSpinner } from "@/components/ui";
import { ClockButton } from "@/features/labor/components/ClockButton";
import { GeofenceMap } from "@/features/labor/components/GeofenceMap";
import { useTimecards } from "@/features/labor/hooks/useTimecards";
export const TimecardsPage: React.FC = () => {
  const {
    selectedWorkerId,
    setSelectedWorkerId,
    project,
    isLoadingProject,
    workers,
    timecards,
    isLoadingCards,
    clockInMutation,
    clockOutMutation,

    activeEntry,
    isClockedIn,
    handleClockEvent,
  } = useTimecards();

  // Provide fallback coords if project lacks them
  const pLat = project?.latitude || 40.7128;
  const pLng = project?.longitude || -74.006;
  const pRad = (project as { geofenceRadius?: number })?.geofenceRadius || 150;

  if (isLoadingProject || isLoadingCards)
    return (
      <div className="p-8">
        <LoadingSpinner />
      </div>
    );
  if (!project) return <div className="text-white">Project not found</div>;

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
