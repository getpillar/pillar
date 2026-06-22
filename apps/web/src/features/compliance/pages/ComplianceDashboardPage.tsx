import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ShieldAlert,
  AlertTriangle,
  Info,
  RefreshCw,
  CheckCircle,
  XCircle,
} from "lucide-react";
import { complianceApi } from "@/lib/api";

import type { LucideIcon } from "lucide-react";
import type { ComplianceAlert, ComplianceAlertSeverity } from "@pillar/shared";

const severityConfig: Record<
  ComplianceAlertSeverity,
  { icon: LucideIcon; bg: string; text: string; border: string; label: string }
> = {
  expired: {
    icon: XCircle,
    bg: "bg-red-50",
    text: "text-red-700",
    border: "border-red-200",
    label: "Expired",
  },
  critical: {
    icon: ShieldAlert,
    bg: "bg-orange-50",
    text: "text-orange-700",
    border: "border-orange-200",
    label: "Critical (<= 14 days)",
  },
  warning: {
    icon: AlertTriangle,
    bg: "bg-amber-50",
    text: "text-amber-700",
    border: "border-amber-200",
    label: "Warning (<= 30 days)",
  },
  info: {
    icon: Info,
    bg: "bg-blue-50",
    text: "text-blue-700",
    border: "border-blue-200",
    label: "Info (> 30 days)",
  },
};

export function ComplianceDashboardPage() {
  const queryClient = useQueryClient();
  const [filterSeverity, setFilterSeverity] = useState<string>("");

  const { data: summaryData, isLoading: isLoadingSummary } = useQuery({
    queryKey: ["compliance-dashboard-summary"],
    queryFn: () => complianceApi.getDashboardSummary(),
  });

  const { data: alertsData, isLoading: isLoadingAlerts } = useQuery({
    queryKey: ["compliance-alerts", filterSeverity],
    queryFn: () =>
      complianceApi.getAlerts(
        filterSeverity ? { severity: filterSeverity } : undefined,
      ),
  });

  const scanMutation = useMutation({
    mutationFn: () => complianceApi.triggerScan(),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["compliance-dashboard-summary"],
      });
      queryClient.invalidateQueries({ queryKey: ["compliance-alerts"] });
    },
  });

  const ackMutation = useMutation({
    mutationFn: (id: string) => complianceApi.acknowledgeAlert(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["compliance-alerts"] });
    },
  });

  const dismissMutation = useMutation({
    mutationFn: (id: string) => complianceApi.dismissAlert(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["compliance-alerts"] });
      queryClient.invalidateQueries({
        queryKey: ["compliance-dashboard-summary"],
      });
    },
  });

  const summary = summaryData?.data?.data;
  const alerts = alertsData?.data?.data || [];

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">
            Compliance & Expiry Dashboard
          </h2>
          <p className="text-sm text-gray-500 mt-1">
            Unified view of upcoming expirations for certs, permits, and COIs.
          </p>
        </div>
        <button
          onClick={() => scanMutation.mutate()}
          disabled={scanMutation.isPending}
          className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-gray-200 text-gray-700 font-medium rounded-lg hover:bg-gray-50 disabled:opacity-50"
        >
          <RefreshCw
            className={`h-4 w-4 ${scanMutation.isPending ? "animate-spin" : ""}`}
          />
          {scanMutation.isPending ? "Scanning..." : "Run Compliance Scan"}
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-gray-200 p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium text-gray-500">Expired</h3>
            <XCircle className="h-5 w-5 text-red-500" />
          </div>
          <p className="text-3xl font-bold text-gray-900 mt-4">
            {isLoadingSummary ? "-" : summary?.alertsBySeverity.expired || 0}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium text-gray-500">
              Critical (≤14 days)
            </h3>
            <ShieldAlert className="h-5 w-5 text-orange-500" />
          </div>
          <p className="text-3xl font-bold text-gray-900 mt-4">
            {isLoadingSummary ? "-" : summary?.alertsBySeverity.critical || 0}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium text-gray-500">
              Warning (≤30 days)
            </h3>
            <AlertTriangle className="h-5 w-5 text-amber-500" />
          </div>
          <p className="text-3xl font-bold text-gray-900 mt-4">
            {isLoadingSummary ? "-" : summary?.alertsBySeverity.warning || 0}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium text-gray-500">
              Total Active Alerts
            </h3>
            <Info className="h-5 w-5 text-blue-500" />
          </div>
          <p className="text-3xl font-bold text-gray-900 mt-4">
            {isLoadingSummary ? "-" : summary?.totalActiveAlerts || 0}
          </p>
        </div>
      </div>

      {/* Alerts List */}
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-gray-200 flex items-center justify-between bg-gray-50">
          <h3 className="font-semibold text-gray-900">Active Alerts</h3>
          <select
            value={filterSeverity}
            onChange={(e) => setFilterSeverity(e.target.value)}
            className="px-3 py-1.5 border border-gray-200 rounded-lg text-sm bg-white"
          >
            <option value="">All Severities</option>
            <option value="expired">Expired</option>
            <option value="critical">Critical</option>
            <option value="warning">Warning</option>
            <option value="info">Info</option>
          </select>
        </div>

        {isLoadingAlerts ? (
          <div className="p-12 text-center text-gray-500">
            Loading alerts...
          </div>
        ) : alerts.length === 0 ? (
          <div className="p-12 text-center">
            <CheckCircle className="h-12 w-12 text-green-400 mx-auto mb-3" />
            <h3 className="text-lg font-medium text-gray-900">All clear!</h3>
            <p className="text-gray-500 mt-1">
              No compliance alerts found for the selected criteria.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-gray-100">
            {alerts.map((alert: ComplianceAlert) => {
              const conf =
                severityConfig[alert.severity] || severityConfig.info;
              const Icon = conf.icon;

              return (
                <li
                  key={alert.id}
                  className="p-4 hover:bg-gray-50 transition-colors"
                >
                  <div className="flex items-start justify-between">
                    <div className="flex gap-4">
                      <div className={`mt-1 p-2 rounded-lg ${conf.bg}`}>
                        <Icon className={`h-5 w-5 ${conf.text}`} />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="font-semibold text-gray-900">
                            {alert.entityName}
                          </h4>
                          <span className="px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-600 capitalize">
                            {alert.entityType.replace(/_/g, " ")}
                          </span>
                          {alert.status === "acknowledged" && (
                            <span className="px-2 py-0.5 rounded text-xs font-medium bg-purple-100 text-purple-700">
                              Acknowledged
                            </span>
                          )}
                        </div>

                        <div className="mt-1 text-sm text-gray-600">
                          {alert.relatedName && (
                            <span className="mr-3">
                              Related: <strong>{alert.relatedName}</strong>
                            </span>
                          )}
                          <span className={conf.text}>
                            Expires:{" "}
                            {new Date(
                              alert.expirationDate,
                            ).toLocaleDateString()}{" "}
                            (
                            {alert.daysUntilExpiry <= 0
                              ? "Expired"
                              : `${alert.daysUntilExpiry} days left`}
                            )
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {alert.status === "active" && (
                        <button
                          onClick={() => ackMutation.mutate(alert.id)}
                          disabled={ackMutation.isPending}
                          className="px-3 py-1.5 text-sm font-medium text-blue-600 hover:bg-blue-50 rounded-md"
                        >
                          Acknowledge
                        </button>
                      )}
                      <button
                        onClick={() => dismissMutation.mutate(alert.id)}
                        disabled={dismissMutation.isPending}
                        className="px-3 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-100 rounded-md"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
