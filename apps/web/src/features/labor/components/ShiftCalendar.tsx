import React from "react";
import type { ShiftAssignment } from "@pillar/shared";

interface ShiftCalendarProps {
  shifts: ShiftAssignment[];
  startDate: string;
  endDate: string;
}

export const ShiftCalendar: React.FC<ShiftCalendarProps> = ({ shifts }) => {
  // Simple rendering of shifts as a list for this milestone
  return (
    <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg p-6 overflow-x-auto">
      <h3 className="text-lg font-semibold text-white mb-4">Shift Calendar</h3>
      <div className="min-w-[800px]">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr>
              <th className="border-b border-[#1A1A1A] py-3 px-4 text-xs font-medium text-gray-400 uppercase">
                Worker
              </th>
              <th className="border-b border-[#1A1A1A] py-3 px-4 text-xs font-medium text-gray-400 uppercase">
                Project
              </th>
              <th className="border-b border-[#1A1A1A] py-3 px-4 text-xs font-medium text-gray-400 uppercase">
                Date
              </th>
              <th className="border-b border-[#1A1A1A] py-3 px-4 text-xs font-medium text-gray-400 uppercase">
                Time
              </th>
              <th className="border-b border-[#1A1A1A] py-3 px-4 text-xs font-medium text-gray-400 uppercase">
                Hours
              </th>
              <th className="border-b border-[#1A1A1A] py-3 px-4 text-xs font-medium text-gray-400 uppercase">
                Status
              </th>
            </tr>
          </thead>
          <tbody>
            {shifts.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-gray-500">
                  No shifts scheduled in this period.
                </td>
              </tr>
            ) : (
              shifts.map((shift) => (
                <tr
                  key={shift.id}
                  className="border-b border-[#1A1A1A] hover:bg-[#111]"
                >
                  <td className="py-3 px-4 text-sm text-white">
                    {shift.worker?.name || shift.workerId}
                  </td>
                  <td className="py-3 px-4 text-sm text-gray-300">
                    {shift.project?.name || shift.projectId}
                  </td>
                  <td className="py-3 px-4 text-sm text-gray-300">
                    {new Date(shift.shiftDate).toLocaleDateString()}
                  </td>
                  <td className="py-3 px-4 text-sm text-gray-300">
                    {shift.startTime} - {shift.endTime}
                  </td>
                  <td className="py-3 px-4 text-sm text-gray-300">
                    {shift.hoursScheduled}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
                        shift.status === "scheduled"
                          ? "bg-blue-500/10 text-blue-400"
                          : shift.status === "in_progress"
                            ? "bg-yellow-500/10 text-yellow-400"
                            : shift.status === "completed"
                              ? "bg-green-500/10 text-green-400"
                              : "bg-gray-500/10 text-gray-400"
                      }`}
                    >
                      {shift.status.replace("_", " ")}
                    </span>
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
