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
              <input
                type="text"
                placeholder="Enter Project ID to load shifts..."
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full bg-[#1A1A1A] border border-[#333] text-white px-4 py-2 rounded"
              />
            </div>

            {projectId &&
              (isLoadingShifts ? (
                <LoadingSpinner />
              ) : shifts ? (
                <ShiftCalendar
                  shifts={shifts}
                  startDate={startDate}
                  endDate={endDate}
                />
              ) : null)}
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
