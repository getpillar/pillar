import { useState } from "react";
import {
  Plus,
  FileCheck,
  Clock,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Send,
  Trash2,
  Calendar,
  DollarSign,
  FileText,
} from "lucide-react";
import { formatCurrency, type Permit, type PermitStatus } from "@pillar/shared";
import { TableSkeleton } from "@/components/ui/TableSkeleton";
import { usePermits } from "@/features/permits/hooks/usePermits";
import type { LucideIcon } from "lucide-react";

const statusConfig: Record<
  PermitStatus | string,
  { icon: LucideIcon; color: string; label: string }
> = {
  pending: {
    icon: Clock,
    color: "bg-[#1A1A1A] text-[#718096] border border-[#2A2A2A]",
    label: "Pending",
  },
  submitted: {
    icon: FileCheck,
    color: "bg-blue-950/30 text-blue-400 border border-blue-900/40",
    label: "Submitted",
  },
  under_review: {
    icon: Clock,
    color: "bg-amber-950/30 text-amber-400 border border-amber-900/40",
    label: "Under Review",
  },
  approved: {
    icon: CheckCircle,
    color: "bg-green-950/30 text-green-400 border border-green-900/40",
    label: "Approved",
  },
  rejected: {
    icon: XCircle,
    color: "bg-red-950/30 text-red-400 border border-red-900/40",
    label: "Rejected",
  },
  expired: {
    icon: AlertTriangle,
    color: "bg-red-950/30 text-red-400 border border-red-900/40",
    label: "Expired",
  },
};

const filterTabs: Array<{ id: PermitStatus | "all"; label: string }> = [
  { id: "all", label: "All Permits" },
  { id: "pending", label: "Pending" },
  { id: "submitted", label: "Submitted" },
  { id: "under_review", label: "Under Review" },
  { id: "approved", label: "Approved" },
  { id: "expired", label: "Expired" },
];

export function PermitsPage() {
  const {
    projectId,
    showCreate,
    setShowCreate,
    statusFilter,
    setStatusFilter,
    page,
    setPage,
    isLoading,
    permits,
    pagination,
    createMutation,
    submitMutation,
    approveMutation,
    deleteMutation,
  } = usePermits();

  const [approvingPermitId, setApprovingPermitId] = useState<string | null>(
    null,
  );

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-xl font-bold text-white">Municipal Permits</h2>
          <p className="text-sm text-[#718096] mt-0.5">
            Track building permits, compliance conditions, and renewal
            expirations
          </p>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="inline-flex items-center gap-2 px-4 py-2 bg-[#A68B5B] text-[#0A0A0A] font-semibold rounded hover:bg-[#A68B5B]/90 transition-all duration-200"
        >
          <Plus className="h-5 w-5" />
          Add Permit
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="flex gap-2 mb-6 border-b border-[#1A1A1A] pb-3 overflow-x-auto">
        {filterTabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => {
              setStatusFilter(tab.id);
              setPage(1);
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded transition-all ${
              statusFilter === tab.id
                ? "bg-[#A68B5B] text-[#0A0A0A]"
                : "text-[#718096] hover:text-white hover:bg-[#111111]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Content */}
      {isLoading ? (
        <TableSkeleton columns={5} rows={4} />
      ) : permits.length === 0 ? (
        <div className="text-center py-12 bg-[#111111] rounded border border-[#1A1A1A]">
          <FileCheck className="h-12 w-12 text-[#3A3A3A] mx-auto mb-4" />
          <h3 className="font-medium text-white mb-1">No permits found</h3>
          <p className="text-[#718096] text-sm">
            {statusFilter === "all"
              ? "Add project permits to track approvals and renewal dates."
              : `No permits matching "${statusFilter}" status.`}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {permits.map((permit: Permit) => {
            const config = statusConfig[permit.status] || statusConfig.pending;
            const StatusIcon = config.icon;

            return (
              <div
                key={permit.id}
                className="bg-[#111111] rounded border border-[#1A1A1A] p-5 hover:border-[#2A2A2A] transition-all"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-3">
                      <h3 className="font-semibold text-white text-base">
                        {permit.permitType}
                      </h3>
                      {permit.permitNumber && (
                        <span className="text-xs font-mono px-2 py-0.5 rounded bg-[#1A1A1A] text-[#A68B5B] border border-[#2A2A2A]">
                          #{permit.permitNumber}
                        </span>
                      )}
                    </div>
                    {permit.issuingAgency && (
                      <p className="text-sm text-[#718096] mt-1">
                        Agency: {permit.issuingAgency}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${config.color}`}
                    >
                      <StatusIcon className="h-3.5 w-3.5" />
                      {config.label}
                    </span>

                    {/* Submit Action for Pending */}
                    {permit.status === "pending" && (
                      <button
                        onClick={() => submitMutation.mutate(permit.id)}
                        disabled={submitMutation.isPending}
                        title="Submit to agency"
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded bg-blue-950/40 text-blue-400 border border-blue-900/50 hover:bg-blue-900/50 transition-colors"
                      >
                        <Send className="h-3 w-3" />
                        Submit
                      </button>
                    )}

                    {/* Approve Action for Submitted / Under Review */}
                    {(permit.status === "submitted" ||
                      permit.status === "under_review") && (
                      <button
                        onClick={() => setApprovingPermitId(permit.id)}
                        title="Approve permit"
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded bg-green-950/40 text-green-400 border border-green-900/50 hover:bg-green-900/50 transition-colors"
                      >
                        <CheckCircle className="h-3 w-3" />
                        Approve
                      </button>
                    )}

                    {/* Delete Action */}
                    <button
                      onClick={() => {
                        if (
                          window.confirm(
                            `Are you sure you want to delete this ${permit.permitType}?`,
                          )
                        ) {
                          deleteMutation.mutate(permit.id);
                        }
                      }}
                      disabled={deleteMutation.isPending}
                      title="Delete permit"
                      className="p-1 text-[#718096] hover:text-red-400 hover:bg-red-950/20 rounded transition-colors"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Timeline Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4 text-sm bg-[#0D0D0D] p-3 rounded border border-[#1A1A1A]">
                  {permit.submittedAt && (
                    <div className="flex items-center gap-2">
                      <Calendar className="h-4 w-4 text-[#718096]" />
                      <span className="text-[#718096]">Submitted:</span>
                      <span className="text-[#E1E1E1] font-medium">
                        {new Date(permit.submittedAt).toLocaleDateString()}
                      </span>
                    </div>
                  )}

                  {permit.approvedAt && (
                    <div className="flex items-center gap-2">
                      <CheckCircle className="h-4 w-4 text-green-500/70" />
                      <span className="text-[#718096]">Approved:</span>
                      <span className="text-[#E1E1E1] font-medium">
                        {new Date(permit.approvedAt).toLocaleDateString()}
                      </span>
                    </div>
                  )}

                  {permit.expiresAt && (
                    <div
                      className={`flex items-center gap-2 ${
                        permit.isExpired
                          ? "text-red-400"
                          : permit.isExpiringSoon
                            ? "text-amber-400"
                            : "text-[#E1E1E1]"
                      }`}
                    >
                      <Clock className="h-4 w-4" />
                      <span className="text-[#718096]">Expires:</span>
                      <span className="font-medium">
                        {new Date(permit.expiresAt).toLocaleDateString()}
                      </span>
                      {permit.daysToExpiry != null &&
                        permit.daysToExpiry > 0 &&
                        !permit.isExpired && (
                          <span className="text-xs">
                            ({permit.daysToExpiry}d left)
                          </span>
                        )}
                      {permit.isExpired && (
                        <span className="text-xs font-bold">(Expired)</span>
                      )}
                    </div>
                  )}
                </div>

                {/* Fees and Notes */}
                {(permit.fees != null || permit.notes) && (
                  <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-[#718096]">
                    {permit.fees != null && (
                      <div className="inline-flex items-center gap-1 font-mono text-[#E1E1E1]">
                        <DollarSign className="h-3.5 w-3.5 text-[#A68B5B]" />
                        Fees: {formatCurrency(Number(permit.fees))}
                      </div>
                    )}
                    {permit.notes && (
                      <div className="inline-flex items-center gap-1">
                        <FileText className="h-3.5 w-3.5 text-[#718096]" />
                        <span>{permit.notes}</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Expiry Alert Warning */}
                {(permit.isExpired || permit.isExpiringSoon) && (
                  <div
                    className={`mt-3 p-2.5 rounded border ${
                      permit.isExpired
                        ? "bg-red-950/20 text-red-400 border-red-900/30"
                        : "bg-amber-950/20 text-amber-400 border-amber-900/30"
                    } text-xs flex items-center gap-2`}
                  >
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    {permit.isExpired
                      ? "This municipal permit has expired. Submit renewal paperwork immediately to avoid work stoppages."
                      : "This permit is expiring soon. Prepare renewal submission."}
                  </div>
                )}
              </div>
            );
          })}

          {/* Pagination Controls */}
          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-between pt-4 border-t border-[#1A1A1A] text-xs text-[#718096]">
              <span>
                Page {pagination.page} of {pagination.totalPages} (
                {pagination.total} permits total)
              </span>
              <div className="flex gap-2">
                <button
                  onClick={() => setPage(Math.max(1, page - 1))}
                  disabled={page <= 1}
                  className="px-3 py-1 rounded border border-[#1A1A1A] hover:text-white disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  onClick={() =>
                    setPage(Math.min(pagination.totalPages, page + 1))
                  }
                  disabled={page >= pagination.totalPages}
                  className="px-3 py-1 rounded border border-[#1A1A1A] hover:text-white disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Approve Permit Modal */}
      {approvingPermitId && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4 animate-in fade-in duration-200">
          <div className="bg-[#111111] rounded border border-[#1A1A1A] w-full max-w-md p-6 shadow-2xl">
            <h2 className="text-xl font-bold text-white mb-2">
              Approve Permit
            </h2>
            <p className="text-xs text-[#718096] mb-4">
              Enter official permit number and approved expiration date issued
              by the municipality.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const formData = new FormData(e.currentTarget);
                approveMutation.mutate({
                  id: approvingPermitId,
                  data: {
                    permitNumber:
                      (formData.get("permitNumber") as string) || undefined,
                    expiresAt:
                      (formData.get("expiresAt") as string) || undefined,
                  },
                });
                setApprovingPermitId(null);
              }}
            >
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                    Permit Number
                  </label>
                  <input
                    name="permitNumber"
                    placeholder="e.g. BLD-2026-9921"
                    className="w-full px-4 py-2 border border-[#1A1A1A] bg-[#0A0A0A] text-white rounded outline-none focus:border-[#A68B5B] transition-all text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                    Expiration Date
                  </label>
                  <input
                    name="expiresAt"
                    type="date"
                    className="w-full px-4 py-2 border border-[#1A1A1A] bg-[#0A0A0A] text-white rounded outline-none focus:border-[#A68B5B] transition-all text-sm"
                  />
                </div>
              </div>
              <div className="flex gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => setApprovingPermitId(null)}
                  className="flex-1 py-2 border border-[#1A1A1A] rounded text-[#718096] hover:text-white transition-colors text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={approveMutation.isPending}
                  className="flex-1 py-2 bg-green-600 text-white font-semibold rounded hover:bg-green-500 disabled:opacity-50 transition-all text-sm"
                >
                  Confirm Approval
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Permit Modal */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4 animate-in fade-in duration-200">
          <div className="bg-[#111111] rounded border border-[#1A1A1A] w-full max-w-lg p-6 shadow-2xl">
            <h2 className="text-xl font-bold text-white mb-4">Add Permit</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const formData = new FormData(e.currentTarget);
                createMutation.mutate({
                  projectId: projectId!,
                  permitType: formData.get("permitType") as string,
                  permitNumber:
                    (formData.get("permitNumber") as string) || undefined,
                  issuingAgency:
                    (formData.get("issuingAgency") as string) || undefined,
                  fees: formData.get("fees")
                    ? Number(formData.get("fees"))
                    : undefined,
                  expiresAt: formData.get("expiresAt")
                    ? (formData.get("expiresAt") as string)
                    : undefined,
                  notes: (formData.get("notes") as string) || undefined,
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
                    className="w-full px-4 py-2 border border-[#1A1A1A] bg-[#0A0A0A] text-white rounded outline-none focus:border-[#A68B5B] transition-all text-sm"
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
                      placeholder="e.g. BP-2026-102"
                      className="w-full px-4 py-2 border border-[#1A1A1A] bg-[#0A0A0A] text-white rounded outline-none focus:border-[#A68B5B] transition-all text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                      Issuing Agency
                    </label>
                    <input
                      name="issuingAgency"
                      placeholder="e.g. City Building Dept"
                      className="w-full px-4 py-2 border border-[#1A1A1A] bg-[#0A0A0A] text-white rounded outline-none focus:border-[#A68B5B] transition-all text-sm"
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
                      placeholder="0.00"
                      className="w-full px-4 py-2 border border-[#1A1A1A] bg-[#0A0A0A] text-white rounded outline-none focus:border-[#A68B5B] transition-all text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                      Expires On
                    </label>
                    <input
                      name="expiresAt"
                      type="date"
                      className="w-full px-4 py-2 border border-[#1A1A1A] bg-[#0A0A0A] text-white rounded outline-none focus:border-[#A68B5B] transition-all text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                    Notes & Inspection Conditions
                  </label>
                  <textarea
                    name="notes"
                    rows={2}
                    placeholder="Special conditions or inspection notes..."
                    className="w-full px-4 py-2 border border-[#1A1A1A] bg-[#0A0A0A] text-white rounded outline-none focus:border-[#A68B5B] transition-all text-sm"
                  />
                </div>
              </div>
              <div className="flex gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="flex-1 py-2 border border-[#1A1A1A] rounded text-[#718096] hover:text-white transition-colors text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="flex-1 py-2 bg-[#A68B5B] text-[#0A0A0A] font-semibold rounded hover:bg-[#A68B5B]/90 disabled:opacity-50 transition-all text-sm"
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
