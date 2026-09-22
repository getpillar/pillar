import React from "react";
import { PageHeader, LoadingSpinner } from "@/components/ui";

import { CapacityHeatmap } from "@/features/labor/components/CapacityHeatmap";
import { BurnoutAlerts } from "@/features/labor/components/BurnoutAlerts";
import { ShiftCalendar } from "@/features/labor/components/ShiftCalendar";

import { useCapacityPlanner } from "@/features/labor/hooks/useCapacityPlanner";

export const CapacityPlannerPage: React.FC = () => {
  const {
    startDate,
    setStartDate,
    endDate,
    setEndDate,
    projectId,
    setProjectId,
    projects,
    isLoadingProjects,
    summary,
    isLoadingSummary,
    alerts,
    isLoadingAlerts,
    shifts,
    isLoadingShifts,
  } = useCapacityPlanner();

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-start">
        <PageHeader
          title="Labor Capacity Planner"
          description="Optimize workforce allocation and prevent burnout across projects."
        />
        <div className="flex gap-4">
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="bg-[#1A1A1A] border border-[#333] text-white px-3 py-2 rounded"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="bg-[#1A1A1A] border border-[#333] text-white px-3 py-2 rounded"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {isLoadingSummary ? (
            <LoadingSpinner />
          ) : summary ? (
            <CapacityHeatmap summary={summary} />
          ) : null}

          <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg p-6">
            <h3 className="text-lg font-semibold text-white mb-4">
              Project Focus
            </h3>
            <div className="mb-4">
              <label
                htmlFor="capacity-project-select"
                className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2"
              >
                Select Project
              </label>
              {isLoadingProjects ? (
                <div className="flex items-center gap-2 text-sm text-gray-400 py-2">
                  <LoadingSpinner />
                  <span>Loading projects...</span>
                </div>
              ) : projects.length === 0 ? (
                <div className="p-3 bg-[#1A1A1A] border border-[#333] rounded text-sm text-gray-400">
                  No active projects found. Create a project to view shifts and
                  capacity allocations.
                </div>
              ) : (
                <select
                  id="capacity-project-select"
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  className="w-full bg-[#1A1A1A] border border-[#333] text-white px-3 py-2 rounded focus:outline-none focus:border-[#A68B5B] transition-colors"
                >
                  {projects.map(
                    (proj: {
                      id: string;
                      name: string;
                      code?: string | null;
                    }) => (
                      <option key={proj.id} value={proj.id}>
                        {proj.code ? `[${proj.code}] ` : ""}
                        {proj.name}
                      </option>
                    ),
                  )}
                </select>
              )}
            </div>

            {projectId ? (
              isLoadingShifts ? (
                <LoadingSpinner />
              ) : shifts ? (
                <ShiftCalendar
                  shifts={shifts}
                  startDate={startDate}
                  endDate={endDate}
                />
              ) : null
            ) : !isLoadingProjects && projects.length === 0 ? null : (
              <div className="py-8 text-center text-sm text-gray-500">
                Please select a project to display scheduled shifts.
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-1">
          {isLoadingAlerts ? (
            <LoadingSpinner />
          ) : alerts ? (
            <BurnoutAlerts alerts={alerts} />
          ) : null}
        </div>
      </div>
    </div>
  );
};
