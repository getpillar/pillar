import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  Wallet,
  FileText,
  CheckCircle2,
  Check,
  Plus,
} from "lucide-react";
import { retainageApi } from "@/lib/api";
import { PageHeader } from "@/components/ui/PageHeader";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";

export function RetainagePage() {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();

  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);

  // Queries
  const { data: summary, isLoading: loadingSummary } = useQuery({
    queryKey: ["retainage-summary", projectId],
    queryFn: () => retainageApi.getProjectSummary(projectId!),
    enabled: !!projectId,
  });

  const { data: records, isLoading: loadingRecords } = useQuery({
    queryKey: ["retainage-records", projectId],
    queryFn: () => retainageApi.getProjectRecords(projectId!),
    enabled: !!projectId,
  });

  // Mutations
  const approveReleaseMutation = useMutation({
    mutationFn: (releaseId: string) => retainageApi.approveRelease(releaseId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["retainage-records"] });
      queryClient.invalidateQueries({ queryKey: ["retainage-summary"] });
    },
  });

  if (loadingSummary || loadingRecords) {
    return (
      <div className="flex h-full items-center justify-center">
        <LoadingSpinner />
      </div>
    );
  }

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
    }).format(amount);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Retainage Tracking"
        description="Manage subcontractor retainage holdbacks and coordinate releases."
      />

      {/* Summary Dashboard */}
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
        <div className="rounded-lg border bg-white shadow-sm">
          <div className="flex items-center p-6">
            <div className="rounded-full bg-blue-100 p-3 text-blue-600">
              <Wallet className="h-6 w-6" />
            </div>
            <div className="ml-4">
              <p className="text-sm font-medium text-gray-500">
                Total Retained
              </p>
              <h3 className="text-2xl font-bold text-gray-900">
                {formatCurrency(summary?.data.totalHeld || 0)}
              </h3>
            </div>
          </div>
        </div>
        <div className="rounded-lg border bg-white shadow-sm">
          <div className="flex items-center p-6">
            <div className="rounded-full bg-green-100 p-3 text-green-600">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div className="ml-4">
              <p className="text-sm font-medium text-gray-500">
                Total Released
              </p>
              <h3 className="text-2xl font-bold text-gray-900">
                {formatCurrency(summary?.data.totalReleased || 0)}
              </h3>
            </div>
          </div>
        </div>
        <div className="rounded-lg border bg-white shadow-sm">
          <div className="flex items-center p-6">
            <div className="rounded-full bg-orange-100 p-3 text-orange-600">
              <Building2 className="h-6 w-6" />
            </div>
            <div className="ml-4">
              <p className="text-sm font-medium text-gray-500">
                Current Balance Held
              </p>
              <h3 className="text-2xl font-bold text-gray-900">
                {formatCurrency(summary?.data.currentBalance || 0)}
              </h3>
            </div>
          </div>
        </div>
      </div>

      {/* Ledger Table */}
      <div className="rounded-lg border bg-white shadow-sm">
        <div className="border-b px-6 py-4">
          <h3 className="text-lg font-medium">Retainage Ledger</h3>
        </div>
        <div className="p-6">
          {records?.data.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <FileText className="mx-auto h-12 w-12 text-gray-300" />
              <h3 className="mt-2 text-sm font-semibold text-gray-900">
                No retainage records
              </h3>
              <p className="mt-1 text-sm text-gray-500">
                Retainage is calculated automatically from payment applications.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                      Subcontractor
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                      Gross Amount
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                      Retained
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                      Released
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                      Balance
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                      Status
                    </th>
                    <th className="px-6 py-3 text-right text-xs font-medium uppercase tracking-wider text-gray-500">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 bg-white">
                  {records?.data.map((record) => (
                    <tr key={record.id} className="hover:bg-gray-50">
                      <td className="whitespace-nowrap px-6 py-4 text-sm font-medium text-gray-900">
                        {record.subcontractorId
                          ? `Subcontractor ${record.subcontractorId.slice(0, 8)}`
                          : "Unknown Vendor"}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-sm text-gray-500">
                        {formatCurrency(Number(record.grossAmount))}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-sm text-gray-500">
                        {formatCurrency(Number(record.retainedAmount))}
                        <span className="ml-1 text-xs text-gray-400">
                          ({record.retainagePercent}%)
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-sm text-gray-500">
                        {formatCurrency(Number(record.releasedAmount))}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-sm font-medium text-gray-900">
                        {formatCurrency(Number(record.balanceHeld))}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-sm">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            record.status === "held"
                              ? "bg-blue-100 text-blue-800"
                              : record.status === "released"
                                ? "bg-green-100 text-green-800"
                                : "bg-yellow-100 text-yellow-800"
                          }`}
                        >
                          {record.status.replace("_", " ").toUpperCase()}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-right text-sm font-medium">
                        {Number(record.balanceHeld) > 0 && (
                          <button
                            className="inline-flex items-center justify-center rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50 mr-2"
                            onClick={() => setSelectedRecordId(record.id)}
                          >
                            <Plus className="mr-1 w-4 h-4" /> Release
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
        <div className="rounded-lg border bg-white shadow-sm mt-6">
          <div className="border-b px-6 py-4">
            <h3 className="text-lg font-medium">Release History</h3>
          </div>
          <div className="p-6">
            {(() => {
              const selectedRecord = records?.data.find(
                (r) => r.id === selectedRecordId,
              );
              if (
                !selectedRecord ||
                !selectedRecord.releases ||
                selectedRecord.releases.length === 0
              ) {
                return (
                  <p className="text-sm text-gray-500">
                    No release history for this record.
                  </p>
                );
              }
              return (
                <div className="space-y-4">
                  {selectedRecord.releases.map((release) => (
                    <div
                      key={release.id}
                      className="flex items-center justify-between border-b pb-4 last:border-0 last:pb-0"
                    >
                      <div>
                        <div className="flex items-center space-x-2">
                          <span className="font-medium text-gray-900">
                            {formatCurrency(Number(release.releaseAmount))}
                          </span>
                          <span
                            className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                              release.status === "pending"
                                ? "bg-yellow-100 text-yellow-800"
                                : release.status === "approved"
                                  ? "bg-green-100 text-green-800"
                                  : "bg-gray-100 text-gray-800"
                            }`}
                          >
                            {release.status.toUpperCase()}
                          </span>
                        </div>
                        <p className="mt-1 text-sm text-gray-500">
                          Requested for:{" "}
                          {release.releaseReason.replace("_", " ")} on{" "}
                          {new Date(release.releaseDate).toLocaleDateString()}
                        </p>
                      </div>
                      {release.status === "pending" && (
                        <button
                          className="inline-flex items-center justify-center rounded-md border border-transparent bg-blue-600 px-3 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
                          onClick={() =>
                            approveReleaseMutation.mutate(release.id)
                          }
                          disabled={approveReleaseMutation.isPending}
                        >
                          <Check className="mr-2 h-4 w-4" /> Approve
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
