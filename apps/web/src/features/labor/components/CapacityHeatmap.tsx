import React from "react";
import type { CapacitySummary } from "@pillar/shared";

interface CapacityHeatmapProps {
  summary: CapacitySummary;
}

export const CapacityHeatmap: React.FC<CapacityHeatmapProps> = ({
  summary,
}) => {
  return (
    <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg p-6">
      <h3 className="text-lg font-semibold text-white mb-4">
        Capacity Utilization
      </h3>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="p-4 border border-[#1A1A1A] rounded bg-[#111]">
          <div className="text-sm text-gray-400">Total Workers</div>
          <div className="text-2xl text-white font-bold">
            {summary.totalWorkers}
          </div>
        </div>
        <div className="p-4 border border-[#1A1A1A] rounded bg-[#111]">
          <div className="text-sm text-gray-400">Total Scheduled Hrs</div>
          <div className="text-2xl text-white font-bold">
            {summary.totalHoursScheduled}
          </div>
        </div>
        <div className="p-4 border border-[#1A1A1A] rounded bg-[#111]">
          <div className="text-sm text-gray-400">Total Available Hrs</div>
          <div className="text-2xl text-white font-bold">
            {summary.totalHoursAvailable}
          </div>
        </div>
      </div>

      <div className="mt-8">
        <h4 className="text-md font-medium text-white mb-4">
          Project Allocation
        </h4>
        <div className="space-y-4">
          {(summary.projects || []).length === 0 ? (
            <p className="text-sm text-gray-500">
              No projects scheduled for this date range.
            </p>
          ) : (
            summary.projects.map((p) => (
              <div
                key={p.projectId}
                className="p-4 border border-[#1A1A1A] rounded flex justify-between items-center"
              >
                <div>
                  <div className="text-white font-medium">{p.projectName}</div>
                  <div className="text-xs text-gray-400">
                    {p.workersAssigned} workers assigned
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-lg text-white">
                    {p.hoursScheduled} hrs
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
