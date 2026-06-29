import { useEffect, useState } from "react";
import { ScopeCreepData } from "@pillar/shared";
import { projectsApi } from "../../../lib/api";

interface ScopeCreepCardProps {
  projectId: string;
}

export function ScopeCreepCard({ projectId }: ScopeCreepCardProps) {
  const [data, setData] = useState<ScopeCreepData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadData() {
      try {
        const response = await projectsApi.getScopeCreep(projectId);
        setData(response.data.data);
      } catch (err: any) {
        setError(err.message || "Failed to load scope creep data");
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [projectId]);

  if (loading) {
    return (
      <div className="p-6 bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 animate-pulse">
        <div className="h-6 bg-slate-200 dark:bg-slate-700 rounded w-1/3 mb-4"></div>
        <div className="space-y-3">
          <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-full"></div>
          <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-5/6"></div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-red-200 dark:border-red-800">
        <h3 className="text-lg font-semibold text-slate-900 dark:text-white mb-2">Scope Creep</h3>
        <p className="text-red-500 text-sm">{error}</p>
      </div>
    );
  }

  if (!data) return null;

  if (!data.hasBaseline) {
    return (
      <div className="p-6 bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700">
        <h3 className="text-lg font-semibold text-slate-900 dark:text-white mb-2">Scope Creep</h3>
        <p className="text-slate-500 dark:text-slate-400 text-sm">Baseline Data Missing (Set Budget and Start/End Dates)</p>
      </div>
    );
  }

  const getAlertColor = (level: "ok" | "warning" | "critical") => {
    switch (level) {
      case "critical":
        return "text-red-600 dark:text-red-400 bg-red-100 dark:bg-red-900/30";
      case "warning":
        return "text-amber-600 dark:text-amber-400 bg-amber-100 dark:bg-amber-900/30";
      default:
        return "text-emerald-600 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-900/30";
    }
  };

  const getProgressColor = (level: "ok" | "warning" | "critical") => {
    switch (level) {
      case "critical":
        return "bg-red-500";
      case "warning":
        return "bg-amber-500";
      default:
        return "bg-emerald-500";
    }
  };

  return (
    <div className="p-6 bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700">
      <div className="flex items-center justify-between mb-6">
        <h3 className="text-lg font-semibold text-slate-900 dark:text-white">Scope Creep (COs & RFIs)</h3>
      </div>

      <div className="space-y-6">
        {/* Budget Creep */}
        <div>
          <div className="flex justify-between items-end mb-2">
            <div>
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">Budget Impact</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                ${data.budgetImpactAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / ${data.baselineBudget?.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            </div>
            <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${getAlertColor(data.budgetAlertLevel)}`}>
              {data.budgetCreepPercentage.toFixed(1)}%
            </span>
          </div>
          <div className="w-full bg-slate-100 dark:bg-slate-700 rounded-full h-2">
            <div
              className={`h-2 rounded-full ${getProgressColor(data.budgetAlertLevel)} transition-all duration-500`}
              style={{ width: `${Math.min(data.budgetCreepPercentage, 100)}%` }}
            ></div>
          </div>
        </div>

        {/* Schedule Creep */}
        <div>
          <div className="flex justify-between items-end mb-2">
            <div>
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">Schedule Impact</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {data.scheduleImpactDays} days / {data.baselineScheduleDays} days
              </p>
            </div>
            <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${getAlertColor(data.scheduleAlertLevel)}`}>
              {data.scheduleCreepPercentage.toFixed(1)}%
            </span>
          </div>
          <div className="w-full bg-slate-100 dark:bg-slate-700 rounded-full h-2">
            <div
              className={`h-2 rounded-full ${getProgressColor(data.scheduleAlertLevel)} transition-all duration-500`}
              style={{ width: `${Math.min(data.scheduleCreepPercentage, 100)}%` }}
            ></div>
          </div>
        </div>
      </div>
    </div>
  );
}
