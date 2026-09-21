import {
  Plus,
  CheckCircle2,
  Printer,
  PlayCircle,
  AlertTriangle,
  CheckSquare,
  Square,
  FileCheck,
} from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import type { CheckRunDTO, PendingPayable } from "@pillar/shared";
import { useCheckRuns } from "@/features/finance/hooks/useCheckRuns";
import { CreateCheckRunModal } from "@/features/finance/components/CreateCheckRunModal";

function formatCurrency(amount: number | string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(Number(amount));
}

export function CheckRunsPage() {
  const {
    pendingPayables,
    runs,
    isLoading,
    activeDraftRun,
    selectedPayableIds,
    toggleSelectPayable,
    toggleSelectAllPayables,
    clearPayableSelection,
    isPayableSelected,
    isCreateModalOpen,
    setIsCreateModalOpen,
    handleOpenCreateModal,
    createRunMutation,
    approveMutation,
    processMutation,
  } = useCheckRuns();

  if (isLoading) return <LoadingSpinner />;

  const allPayables = pendingPayables?.data || [];
  const allSelected =
    allPayables.length > 0 && selectedPayableIds.length === allPayables.length;
  const someSelected = selectedPayableIds.length > 0 && !allSelected;

  const selectedPayables = allPayables.filter((p) =>
    selectedPayableIds.includes(p.sourceId),
  );
  const totalSelectedAmount = selectedPayables.reduce(
    (sum, p) => sum + Number(p.amount),
    0,
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Batch Check Runs"
        description="Process and approve bulk vendor payments"
        actions={
          <button
            onClick={() => handleOpenCreateModal()}
            disabled={createRunMutation.isPending}
            className="inline-flex items-center justify-center rounded-md border border-transparent bg-[#A68B5B] px-4 py-2 text-sm font-medium text-[#0A0A0A] shadow-sm hover:bg-[#8A7048] focus:outline-none focus:ring-2 focus:ring-[#A68B5B] focus:ring-offset-2 transition-colors disabled:opacity-50"
          >
            <Plus className="-ml-1 mr-2 h-5 w-5" />
            New Check Run
          </button>
        }
      />

      {/* Active Draft Alert Banner */}
      {activeDraftRun && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs rounded">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              <strong>
                Active Draft in Progress ({activeDraftRun.runNumber}):
              </strong>{" "}
              {activeDraftRun.title} ({activeDraftRun.totalItems} items •{" "}
              {formatCurrency(Number(activeDraftRun.totalAmount))}). Complete or
              approve it before creating another run.
            </span>
          </div>
          <button
            onClick={() => approveMutation.mutate(activeDraftRun.id)}
            disabled={approveMutation.isPending}
            className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1 bg-amber-400/20 hover:bg-amber-400/30 text-amber-200 border border-amber-400/30 rounded font-semibold transition-colors shrink-0"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {approveMutation.isPending ? "Approving..." : "Approve Draft"}
          </button>
        </div>
      )}

      {/* Check Runs Grid */}
      <div className="grid gap-6 md:grid-cols-4">
        {runs?.data?.map((run: CheckRunDTO) => (
          <div
            key={run.id}
            className="rounded-lg border border-[#2A2A2A] bg-[#111111] shadow-sm overflow-hidden flex flex-col"
          >
            <div className="border-b border-[#2A2A2A] p-4 bg-[#0A0A0A] flex justify-between items-center">
              <div>
                <h4 className="font-semibold text-white">{run.runNumber}</h4>
                <p className="text-xs text-[#718096]">
                  {new Date(run.runDate).toLocaleDateString()}
                </p>
              </div>
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                  run.status === "approved"
                    ? "bg-green-950/20 text-green-400 border border-green-500/20"
                    : run.status === "processing"
                      ? "bg-blue-100/10 text-blue-400 border border-blue-500/20"
                      : "bg-yellow-100/10 text-yellow-400 border border-yellow-500/20"
                }`}
              >
                {run.status.toUpperCase()}
              </span>
            </div>
            <div className="p-4 flex-1">
              <p className="text-sm font-medium text-[#E1E1E1] mb-1 truncate">
                {run.title}
              </p>
              <p className="text-xs text-[#718096] mb-4">
                {run.totalItems} Items •{" "}
                {run.paymentMethod.replace("_", " ").toUpperCase()}
              </p>
              <h3 className="text-2xl font-bold text-white">
                {formatCurrency(Number(run.totalAmount))}
              </h3>
            </div>
            <div className="border-t border-[#2A2A2A] p-4 bg-[#0A0A0A] flex justify-end gap-2">
              {run.status === "draft" && (
                <button
                  onClick={() => approveMutation.mutate(run.id)}
                  disabled={approveMutation.isPending}
                  className="inline-flex items-center text-xs font-semibold text-[#A68B5B] hover:text-[#C4A875] transition-colors"
                >
                  <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Approve
                </button>
              )}
              {run.status === "approved" && (
                <button
                  onClick={() => processMutation.mutate(run.id)}
                  disabled={processMutation.isPending}
                  className="inline-flex items-center text-xs font-semibold text-green-400 hover:text-green-300 transition-colors"
                >
                  <Printer className="mr-1 h-3.5 w-3.5" /> Print Checks
                </button>
              )}
              {run.status === "processing" && (
                <span className="inline-flex items-center text-xs font-medium text-[#718096]">
                  <PlayCircle className="mr-1 h-3.5 w-3.5" /> Processing
                </span>
              )}
            </div>
          </div>
        ))}
        {runs?.data?.length === 0 && (
          <div className="col-span-full py-12 text-center text-[#718096]">
            No check runs found. Create one to get started.
          </div>
        )}
      </div>

      {/* Pending Payables Queue */}
      <div className="rounded-lg border border-[#2A2A2A] bg-[#111111] shadow-sm mt-8 overflow-hidden">
        <div className="border-b border-[#2A2A2A] px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h3 className="text-lg font-medium text-white">
              Pending Payables Queue
            </h3>
            <p className="text-sm text-[#718096]">
              Approved items waiting to be added to a check run
            </p>
          </div>
          {selectedPayableIds.length > 0 && (
            <div className="flex items-center gap-3">
              <span className="text-xs text-[#A3A3A3]">
                <strong className="text-white">
                  {selectedPayableIds.length} selected
                </strong>{" "}
                ({formatCurrency(totalSelectedAmount)})
              </span>
              <button
                onClick={() => handleOpenCreateModal(selectedPayables)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#A68B5B] hover:bg-[#8A7048] text-[#0A0A0A] text-xs font-semibold uppercase tracking-wider transition-colors"
              >
                <FileCheck className="h-3.5 w-3.5" />
                Create Run With Selected
              </button>
              <button
                onClick={clearPayableSelection}
                className="px-2.5 py-1.5 text-xs text-[#737373] hover:text-white font-medium transition-colors"
              >
                Clear
              </button>
            </div>
          )}
        </div>
        <div className="p-6">
          {allPayables.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[#1A1A1A]">
                <thead>
                  <tr>
                    <th className="w-10 px-4 py-3 text-center">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={
                          allSelected ? true : someSelected ? "mixed" : false
                        }
                        aria-label="Select all payables"
                        onClick={() => toggleSelectAllPayables(allPayables)}
                        className="text-[#718096] hover:text-white transition-colors"
                      >
                        {allSelected ? (
                          <CheckSquare className="h-4 w-4 text-[#A68B5B]" />
                        ) : someSelected ? (
                          <div className="h-4 w-4 rounded border border-[#A68B5B] bg-[#A68B5B]/20 flex items-center justify-center">
                            <div className="h-1.5 w-2 bg-[#A68B5B] rounded-sm" />
                          </div>
                        ) : (
                          <Square className="h-4 w-4 text-[#525252]" />
                        )}
                      </button>
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-[#718096] uppercase tracking-wider">
                      Payee
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-[#718096] uppercase tracking-wider">
                      Source
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-[#718096] uppercase tracking-wider">
                      Description
                    </th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-[#718096] uppercase tracking-wider">
                      Amount
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-[#111111] divide-y divide-[#1A1A1A]">
                  {allPayables.map((item: PendingPayable) => {
                    const isSelected = isPayableSelected(item.sourceId);
                    return (
                      <tr
                        key={item.sourceId}
                        className={`transition-colors ${
                          isSelected
                            ? "bg-[#1C1A14] hover:bg-[#232018]"
                            : "hover:bg-[#151515]"
                        }`}
                      >
                        <td className="w-10 px-4 py-4 text-center">
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={isSelected}
                            aria-label={`Select payable for ${item.payeeName}`}
                            onClick={() => toggleSelectPayable(item.sourceId)}
                            className="text-[#718096] hover:text-white transition-colors"
                          >
                            {isSelected ? (
                              <CheckSquare className="h-4 w-4 text-[#A68B5B]" />
                            ) : (
                              <Square className="h-4 w-4 text-[#525252]" />
                            )}
                          </button>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-white">
                          <div className="flex items-center gap-2">
                            <span>{item.payeeName}</span>
                            <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-[#262626] text-[#A3A3A3]">
                              {item.payeeType}
                            </span>
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-[#718096]">
                          {item.sourceType.replace("_", " ")}
                        </td>
                        <td className="px-6 py-4 text-sm text-[#718096]">
                          {item.description}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-right font-medium text-white">
                          {formatCurrency(item.amount)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-8 text-center text-[#718096]">
              Queue is empty. No approved payables found.
            </div>
          )}
        </div>
      </div>

      {/* Create Check Run Modal */}
      <CreateCheckRunModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSubmit={async (params) => {
          await createRunMutation.mutateAsync(params);
        }}
        pendingPayables={allPayables}
        initialSelectedPayableIds={selectedPayableIds}
        isSubmitting={createRunMutation.isPending}
        hasActiveDraft={!!activeDraftRun}
        activeDraftRunNumber={activeDraftRun?.runNumber}
      />
    </div>
  );
}
