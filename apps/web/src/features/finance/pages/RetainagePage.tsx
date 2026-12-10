import {
  Building2,
  Wallet,
  FileText,
  CheckCircle2,
  Check,
  Plus,
  Clock,
} from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";

import { useRetainage } from "@/features/finance/hooks/useRetainage";
import { RequestReleaseModal } from "@/features/finance/components/RequestReleaseModal";
import { formatCurrency } from "@pillar/shared";

export function RetainagePage() {
  const {
    selectedRecordId,
    setSelectedRecordId,
    summary,
    loadingSummary,
    records,
    loadingRecords,
    agingReport,
    approveReleaseMutation,
    requestReleaseMutation,
    isReleaseModalOpen,
    setIsReleaseModalOpen,
    releasingRecord,
    handleOpenReleaseModal,
  } = useRetainage();

  if (loadingSummary || loadingRecords) {
    return (
      <div className="flex h-full items-center justify-center">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Retainage Tracking"
        description="Manage subcontractor retainage holdbacks and coordinate releases."
      />

      {/* Summary Dashboard */}
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
        <div className="rounded-lg border bg-[#111111] shadow-sm">
          <div className="flex items-center p-6">
            <div className="rounded-full bg-blue-100 p-3 text-[#A68B5B]">
              <Wallet className="h-6 w-6" />
            </div>
            <div className="ml-4">
              <p className="text-sm font-medium text-[#718096]">
                Total Retained
              </p>
              <h3 className="text-2xl font-bold text-white">
                {formatCurrency(summary?.data.totalHeld || 0)}
              </h3>
            </div>
          </div>
        </div>
        <div className="rounded-lg border bg-[#111111] shadow-sm">
          <div className="flex items-center p-6">
            <div className="rounded-full bg-green-950/20 p-3 text-green-400">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div className="ml-4">
              <p className="text-sm font-medium text-[#718096]">
                Total Released
              </p>
              <h3 className="text-2xl font-bold text-white">
                {formatCurrency(summary?.data.totalReleased || 0)}
              </h3>
            </div>
          </div>
        </div>
        <div className="rounded-lg border bg-[#111111] shadow-sm">
          <div className="flex items-center p-6">
            <div className="rounded-full bg-orange-100 p-3 text-orange-600">
              <Building2 className="h-6 w-6" />
            </div>
            <div className="ml-4">
              <p className="text-sm font-medium text-[#718096]">
                Current Balance Held
              </p>
              <h3 className="text-2xl font-bold text-white">
                {formatCurrency(summary?.data.currentBalance || 0)}
              </h3>
            </div>
          </div>
        </div>
      </div>

      {/* Retainage Aging Schedule Breakdown */}
      {agingReport?.data?.overallBuckets && (
        <div className="rounded-lg border border-[#1A1A1A] bg-[#111111] p-6 space-y-4">
          <h3 className="text-sm font-bold text-[#A68B5B] uppercase tracking-wider">
            Retainage Aging Schedule (Duration Held)
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="p-4 bg-[#0A0A0A] border border-[#1A1A1A] rounded">
              <p className="text-xs text-[#718096] uppercase font-semibold">
                Under 30 Days
              </p>
              <p className="text-lg font-bold text-white mt-1">
                {formatCurrency(agingReport.data.overallBuckets.under30Days)}
              </p>
            </div>
            <div className="p-4 bg-[#0A0A0A] border border-[#1A1A1A] rounded">
              <p className="text-xs text-[#718096] uppercase font-semibold">
                30 – 60 Days
              </p>
              <p className="text-lg font-bold text-yellow-400 mt-1">
                {formatCurrency(agingReport.data.overallBuckets.days30To60)}
              </p>
            </div>
            <div className="p-4 bg-[#0A0A0A] border border-[#1A1A1A] rounded">
              <p className="text-xs text-[#718096] uppercase font-semibold">
                61 – 90 Days
              </p>
              <p className="text-lg font-bold text-orange-400 mt-1">
                {formatCurrency(agingReport.data.overallBuckets.days61To90)}
              </p>
            </div>
            <div className="p-4 bg-[#0A0A0A] border border-[#1A1A1A] rounded">
              <p className="text-xs text-[#718096] uppercase font-semibold">
                Over 90 Days
              </p>
              <p className="text-lg font-bold text-red-400 mt-1">
                {formatCurrency(agingReport.data.overallBuckets.over90Days)}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Ledger Table */}
      <div className="rounded-lg border bg-[#111111] shadow-sm">
        <div className="border-b px-6 py-4">
          <h3 className="text-lg font-medium">Retainage Ledger</h3>
        </div>
        <div className="p-6">
          {records?.data.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <FileText
                className="mx-auto h-12 w-12 text-[#94A3B8]"
                aria-hidden="true"
              />
              <h3 className="mt-2 text-sm font-semibold text-white">
                No retainage records
              </h3>
              <p className="mt-1 text-sm text-[#94A3B8]">
                Retainage is calculated automatically from payment applications.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[#1A1A1A]">
                <thead className="bg-[#0A0A0A]">
                  <tr>
                    <th
                      scope="col"
                      className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-[#94A3B8]"
                    >
                      Subcontractor
                    </th>
                    <th
                      scope="col"
                      className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-[#94A3B8]"
                    >
                      Gross Amount
                    </th>
                    <th
                      scope="col"
                      className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-[#94A3B8]"
                    >
                      Retained
                    </th>
                    <th
                      scope="col"
                      className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-[#94A3B8]"
                    >
                      Released
                    </th>
                    <th
                      scope="col"
                      className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-[#94A3B8]"
                    >
                      Balance
                    </th>
                    <th
                      scope="col"
                      className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-[#94A3B8]"
                    >
                      Status
                    </th>
                    <th
                      scope="col"
                      className="px-6 py-3 text-right text-xs font-medium uppercase tracking-wider text-[#94A3B8]"
                    >
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A1A1A] bg-[#111111]">
                  {records?.data.map((record) => (
                    <tr key={record.id} className="hover:bg-[#0A0A0A]">
                      <td className="whitespace-nowrap px-6 py-4 text-sm font-medium text-white">
                        {record.subcontractorId
                          ? `Subcontractor ${record.subcontractorId.slice(0, 8)}`
                          : "Unknown Vendor"}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-sm text-[#CBD5E1]">
                        {formatCurrency(Number(record.grossAmount))}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-sm text-[#CBD5E1]">
                        {formatCurrency(Number(record.retainedAmount))}
                        <span className="ml-1 text-xs text-[#94A3B8]">
                          ({record.retainagePercent}%)
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-sm text-[#CBD5E1]">
                        {formatCurrency(Number(record.releasedAmount))}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-sm font-medium text-white">
                        {formatCurrency(Number(record.balanceHeld))}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-sm">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            record.status === "held"
                              ? "bg-blue-100 text-blue-800"
                              : record.status === "released"
                                ? "bg-green-950/20 text-green-800"
                                : "bg-yellow-100 text-yellow-800"
                          }`}
                        >
                          {record.status.replace("_", " ").toUpperCase()}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-right text-sm font-medium">
                        <button
                          className="inline-flex items-center justify-center rounded-md border border-[#2A2A2A] bg-[#171717] px-3 py-1.5 text-xs font-medium text-[#E1E1E1] shadow-sm hover:bg-[#222222] mr-2 transition-colors"
                          onClick={() =>
                            setSelectedRecordId(
                              selectedRecordId === record.id ? null : record.id,
                            )
                          }
                        >
                          <Clock className="mr-1.5 w-3.5 h-3.5 text-[#737373]" />
                          {selectedRecordId === record.id
                            ? "Hide History"
                            : "History"}
                        </button>
                        {Number(record.balanceHeld) > 0 && (
                          <button
                            className="inline-flex items-center justify-center rounded-md border border-transparent bg-[#A68B5B] px-3 py-1.5 text-xs font-semibold text-[#0A0A0A] shadow-sm hover:bg-[#8A7048] transition-colors"
                            onClick={() => handleOpenReleaseModal(record)}
                          >
                            <Plus className="mr-1 w-3.5 h-3.5" /> Request
                            Release
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Sub-level releases view (for the selected record) */}
      {selectedRecordId && (
        <div className="rounded-lg border bg-[#111111] shadow-sm mt-6">
          {(() => {
            const selectedRecord = records?.data.find(
              (r) => r.id === selectedRecordId,
            );
            if (!selectedRecord) return null;

            return (
              <>
                <div className="border-b border-[#2A2A2A] px-6 py-4 flex items-center justify-between">
                  <div>
                    <h3 className="text-lg font-medium text-white">
                      Release History
                    </h3>
                    <p className="text-xs text-[#718096] mt-0.5">
                      Record:{" "}
                      {selectedRecord.subcontractorId
                        ? `Subcontractor ${selectedRecord.subcontractorId.slice(0, 8)}`
                        : "Unknown Vendor"}{" "}
                      • Balance Held:{" "}
                      {formatCurrency(Number(selectedRecord.balanceHeld))}
                    </p>
                  </div>
                  {Number(selectedRecord.balanceHeld) > 0 && (
                    <button
                      className="inline-flex items-center justify-center rounded-md border border-transparent bg-[#A68B5B] px-3 py-1.5 text-xs font-semibold text-[#0A0A0A] shadow-sm hover:bg-[#8A7048] transition-colors"
                      onClick={() => handleOpenReleaseModal(selectedRecord)}
                    >
                      <Plus className="mr-1 w-3.5 h-3.5" /> Request Release
                    </button>
                  )}
                </div>
                <div className="p-6">
                  {!selectedRecord.releases ||
                  selectedRecord.releases.length === 0 ? (
                    <div className="py-6 text-center">
                      <p className="text-sm text-[#718096]">
                        No release history for this record.
                      </p>
                      {Number(selectedRecord.balanceHeld) > 0 && (
                        <button
                          className="mt-3 inline-flex items-center justify-center rounded-md border border-transparent bg-[#A68B5B] px-3 py-1.5 text-xs font-semibold text-[#0A0A0A] shadow-sm hover:bg-[#8A7048] transition-colors"
                          onClick={() => handleOpenReleaseModal(selectedRecord)}
                        >
                          <Plus className="mr-1 w-3.5 h-3.5" /> Request First
                          Release
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {selectedRecord.releases.map((release) => (
                        <div
                          key={release.id}
                          className="flex items-center justify-between border-b border-[#1A1A1A] pb-4 last:border-0 last:pb-0"
                        >
                          <div>
                            <div className="flex items-center space-x-2">
                              <span className="font-medium text-white">
                                {formatCurrency(Number(release.releaseAmount))}
                              </span>
                              <span
                                className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                                  release.status === "pending"
                                    ? "bg-yellow-100 text-yellow-800"
                                    : release.status === "approved"
                                      ? "bg-green-950/20 text-green-800"
                                      : "bg-[#1A1A1A] text-gray-800"
                                }`}
                              >
                                {release.status.toUpperCase()}
                              </span>
                            </div>
                            <p className="mt-1 text-sm text-[#718096]">
                              Requested for:{" "}
                              {release.releaseReason.replace("_", " ")} on{" "}
                              {new Date(
                                release.releaseDate,
                              ).toLocaleDateString()}
                            </p>
                          </div>
                          {release.status === "pending" && (
                            <button
                              className="inline-flex items-center justify-center rounded-md border border-transparent bg-[#A68B5B] px-3 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-[#A68B5B]/90 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
                              onClick={() =>
                                approveReleaseMutation.mutate({
                                  releaseId: release.id,
                                })
                              }
                              disabled={approveReleaseMutation.isPending}
                            >
                              <Check className="mr-2 h-4 w-4" /> Approve
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            );
          })()}
        </div>
      )}

      {/* Release Request Modal */}
      <RequestReleaseModal
        isOpen={isReleaseModalOpen}
        onClose={() => setIsReleaseModalOpen(false)}
        record={releasingRecord}
        onSubmit={async (payload) => {
          if (releasingRecord) {
            await requestReleaseMutation.mutateAsync({
              recordId: releasingRecord.id,
              payload,
            });
          }
        }}
        isSubmitting={requestReleaseMutation.isPending}
      />
    </div>
  );
}
