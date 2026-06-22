import React from "react";
import type { BurnoutAlert } from "@pillar/shared";

interface BurnoutAlertsProps {
  alerts: BurnoutAlert[];
}

export const BurnoutAlerts: React.FC<BurnoutAlertsProps> = ({ alerts }) => {
  if (alerts.length === 0) {
    return (
      <div className="bg-[#0A0A0A] border border-green-900 rounded-lg p-6 flex flex-col items-center justify-center min-h-[150px]">
        <div className="text-green-500 mb-2">
          <svg
            className="w-8 h-8"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M5 13l4 4L19 7"
            />
          </svg>
        </div>
        <p className="text-sm text-green-400">
          All workers are within capacity limits.
        </p>
      </div>
    );
  }

  return (
    <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg p-6">
      <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
        <svg
          className="w-5 h-5 text-red-500"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
          />
        </svg>
        Burnout Alerts
      </h3>
      <div className="space-y-3">
        {alerts.map((alert) => (
          <div
            key={alert.workerId}
            className={`p-3 border rounded flex justify-between items-center ${
              alert.status === "critical"
                ? "bg-red-950/20 border-red-900/50"
                : "bg-orange-950/20 border-orange-900/50"
            }`}
          >
            <div>
              <div className="text-white font-medium text-sm flex items-center gap-2">
                {alert.workerName}
                <span
                  className={`text-[10px] uppercase px-1.5 py-0.5 rounded ${
                    alert.status === "critical"
                      ? "bg-red-500/20 text-red-400"
                      : "bg-orange-500/20 text-orange-400"
                  }`}
                >
                  {alert.status}
                </span>
              </div>
              <div className="text-xs text-gray-400">{alert.role}</div>
            </div>
            <div className="text-right">
              <div
                className={`text-sm font-bold ${
                  alert.status === "critical"
                    ? "text-red-400"
                    : "text-orange-400"
                }`}
              >
                {alert.utilizationPercentage}%
              </div>
              <div className="text-xs text-gray-500">
                {alert.scheduledHours} / {alert.maxHoursPerWeek} hrs
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
