import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  FileCheck,
  Clock,
  AlertTriangle,
  CheckCircle,
  XCircle,
} from "lucide-react";
import { api } from "@/lib/api";
import { formatCurrency } from "@pillar/shared";
import { TableSkeleton } from "@/components/ui/TableSkeleton";

import type { LucideIcon } from "lucide-react";

interface PermitItem {
  id: string;
  permitNumber?: string;
  permitType?: string;
  type: string;
  status: string;
  projectId: string;
  issuingAgency?: string;
  issuingAuthority?: string;
  fees?: number;
  fee?: number;
  submittedAt?: string;
  approvedAt?: string;
  issueDate?: string;
  expiryDate?: string;
  expiresAt?: string;
  isExpired?: boolean;
  isExpiringSoon?: boolean;
  daysToExpiry?: number | null;
  notes?: string;
}

const statusConfig: Record<
  string,
  { icon: LucideIcon; color: string; label: string }
> = {
  pending: {
    icon: Clock,
    color: "bg-[#1A1A1A] text-[#718096]",
    label: "Pending",
  },
  submitted: {
    icon: FileCheck,
    color: "bg-blue-100 text-[#A68B5B]",
    label: "Submitted",
  },
  under_review: {
    icon: Clock,
    color: "bg-amber-100 text-amber-400",
    label: "Under Review",
  },
  approved: {
    icon: CheckCircle,
    color: "bg-green-950/20 text-green-400",
    label: "Approved",
  },
  rejected: {
    icon: XCircle,
    color: "bg-red-100 text-red-400",
    label: "Rejected",
  },
  expired: {
    icon: AlertTriangle,
    color: "bg-red-100 text-red-400",
    label: "Expired",
  },
};

export function PermitsPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [showCreate, setShowCreate] = useState(false);
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["permits", projectId],
    queryFn: () => api.get(`/permits/projects/${projectId}`),
    enabled: !!projectId,
  });

  const createMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      api.post("/permits", { ...data, projectId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["permits"] });
      setShowCreate(false);
    },
  });

  const permits = data?.data?.data || [];

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl font-bold text-white">Permits</h2>
        <button
          onClick={() => setShowCreate(true)}
          className="inline-flex items-center gap-2 px-4 py-2 bg-[#A68B5B] text-[#0A0A0A] font-semibold rounded hover:bg-[#A68B5B]/90 transition-all duration-250"
        >
          <Plus className="h-5 w-5" />
          Add Permit
        </button>
      </div>

      {isLoading ? (
        <TableSkeleton columns={5} rows={4} />
      ) : permits.length === 0 ? (
        <div className="text-center py-12 bg-[#111111] rounded border border-[#1A1A1A]">
          <FileCheck className="h-12 w-12 text-[#3A3A3A] mx-auto mb-4" />
          <h3 className="font-medium text-white mb-1">No permits tracked</h3>
          <p className="text-[#718096] text-sm">Add permits to track their status.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {permits.map((permit: PermitItem) => {
            const config = statusConfig[permit.status] || statusConfig.pending;
            const StatusIcon = config.icon;

            return (
              <div
                key={permit.id}
                className="bg-[#111111] rounded border border-[#1A1A1A] p-4 hover:border-[#2A2A2A] transition-all"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-semibold text-white">
                      {permit.permitType}
                    </h3>
                    {permit.permitNumber && (
                      <p className="text-sm text-[#718096] mt-0.5">
                        #{permit.permitNumber}
                      </p>
                    )}
                    {permit.issuingAgency && (
                      <p className="text-sm text-[#718096] mt-0.5">
                        {permit.issuingAgency}
                      </p>
                    )}
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold ${config.color}`}
                  >
                    <StatusIcon className="h-3.5 w-3.5" />
                    {config.label}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-4 mt-4 text-sm">
                  {permit.submittedAt && (
                    <div>
                      <span className="text-[#718096]">Submitted:</span>{" "}
                      <span className="text-[#E1E1E1]">{new Date(permit.submittedAt).toLocaleDateString()}</span>
                    </div>
                  )}
                  {permit.approvedAt && (
                    <div>
                      <span className="text-[#718096]">Approved:</span>{" "}
                      <span className="text-[#E1E1E1]">{new Date(permit.approvedAt).toLocaleDateString()}</span>
                    </div>
                  )}
                  {permit.expiresAt && (
                    <div
                      className={
                        permit.isExpired
                          ? "text-red-400"
                          : permit.isExpiringSoon
                            ? "text-amber-400"
                            : "text-[#E1E1E1]"
                      }
                    >
                      <span className="text-[#718096]">Expires:</span>{" "}
                      {new Date(permit.expiresAt).toLocaleDateString()}
                      {permit.daysToExpiry != null &&
                        permit.daysToExpiry > 0 &&
                        !permit.isExpired && (
                          <span className="ml-1">
                            ({permit.daysToExpiry} days)
                          </span>
                        )}
                      {permit.isExpired && (
                        <span className="ml-1">(Expired)</span>
                      )}
                    </div>
                  )}
                </div>

                {permit.fees && (
                  <div className="mt-3 pt-3 border-t border-[#1A1A1A] text-sm">
                    <span className="text-[#718096]">Fees:</span>{" "}
                    <span className="text-[#E1E1E1]">{formatCurrency(Number(permit.fees))}</span>
                  </div>
                )}

                {(permit.isExpired || permit.isExpiringSoon) && (
                  <div
                    className={`mt-3 p-2.5 rounded border ${permit.isExpired ? "bg-red-950/20 text-red-400 border-red-900/30" : "bg-amber-950/20 text-amber-400 border-amber-900/30"} text-sm flex items-center gap-2`}
                  >
                    <AlertTriangle className="h-4 w-4" />
                    {permit.isExpired
                      ? "This permit has expired. Renewal required."
                      : "This permit is expiring soon."}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create Modal */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4 animate-in fade-in duration-200">
          <div className="bg-[#111111] rounded border border-[#1A1A1A] w-full max-w-lg p-6 shadow-2xl">
            <h2 className="text-xl font-bold text-white mb-4">Add Permit</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const formData = new FormData(e.currentTarget);
                createMutation.mutate({
                  permitType: formData.get("permitType"),
                  permitNumber: formData.get("permitNumber") || undefined,
                  issuingAgency: formData.get("issuingAgency") || undefined,
                  fees: formData.get("fees")
                    ? Number(formData.get("fees"))
                    : undefined,
                  expiresAt: formData.get("expiresAt") || undefined,
                  notes: formData.get("notes") || undefined,
                });
              }}
            >
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                    Permit Type *
                  </label>
                  <select
                    name="permitType"
                    required
                    className="w-full px-4 py-2 border border-[#1A1A1A] bg-[#0A0A0A] text-white rounded outline-none focus:border-[#A68B5B] transition-all"
                  >
                    <option value="">Select type</option>
                    <option value="Building Permit">Building Permit</option>
                    <option value="Electrical Permit">Electrical Permit</option>
                    <option value="Plumbing Permit">Plumbing Permit</option>
                    <option value="HVAC Permit">HVAC Permit</option>
                    <option value="Demolition Permit">Demolition Permit</option>
                    <option value="Zoning Approval">Zoning Approval</option>
                    <option value="Environmental Permit">
                      Environmental Permit
                    </option>
                    <option value="Fire Safety Permit">
                      Fire Safety Permit
                    </option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                      Permit Number
                    </label>
                    <input
                      name="permitNumber"
                      className="w-full px-4 py-2 border border-[#1A1A1A] bg-[#0A0A0A] text-white rounded outline-none focus:border-[#A68B5B] transition-all"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                      Issuing Agency
                    </label>
                    <input
                      name="issuingAgency"
                      className="w-full px-4 py-2 border border-[#1A1A1A] bg-[#0A0A0A] text-white rounded outline-none focus:border-[#A68B5B] transition-all"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                      Fees ($)
                    </label>
                    <input
                      name="fees"
                      type="number"
                      step="0.01"
                      className="w-full px-4 py-2 border border-[#1A1A1A] bg-[#0A0A0A] text-white rounded outline-none focus:border-[#A68B5B] transition-all"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                      Expires On
                    </label>
                    <input
                      name="expiresAt"
                      type="date"
                      className="w-full px-4 py-2 border border-[#1A1A1A] bg-[#0A0A0A] text-white rounded outline-none focus:border-[#A68B5B] transition-all"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                    Notes
                  </label>
                  <textarea
                    name="notes"
                    rows={2}
                    className="w-full px-4 py-2 border border-[#1A1A1A] bg-[#0A0A0A] text-white rounded outline-none focus:border-[#A68B5B] transition-all"
                  />
                </div>
              </div>
              <div className="flex gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="flex-1 py-2 border border-[#1A1A1A] rounded text-[#718096] hover:text-white hover:bg-[#111111]/[0.02] transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="flex-1 py-2 bg-[#A68B5B] text-[#0A0A0A] font-semibold rounded hover:bg-[#A68B5B]/90 disabled:opacity-50 transition-all"
                >
                  {createMutation.isPending ? "Adding..." : "Add Permit"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
