import { Plus, CheckCircle2, Printer, PlayCircle } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { CheckRunDTO } from "@pillar/shared";

function formatCurrency(amount: number | string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(Number(amount));
}

import { useCheckRuns } from "@/features/finance/hooks/useCheckRuns";

export function CheckRunsPage() {
  const {
    pendingPayables,
    runs,
    isLoading,
    createRunMutation,
    approveMutation,
    processMutation,
    handleCreateRun,
  } = useCheckRuns();

  if (isLoading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Batch Check Runs"
        description="Process and approve bulk vendor payments"
        actions={
          <button
            onClick={handleCreateRun}
            disabled={createRunMutation.isPending}
            className="inline-flex items-center justify-center rounded-md border border-transparent bg-[#A68B5B] px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-[#A68B5B]/90 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
          >
            <Plus className="-ml-1 mr-2 h-5 w-5" />
            {createRunMutation.isPending ? "Creating..." : "New Check Run"}
          </button>
        }
      />

      <div className="grid gap-6 md:grid-cols-4">
        {runs?.data?.map((run: CheckRunDTO) => (
          <div
            key={run.id}
            className="rounded-lg border bg-[#111111] shadow-sm overflow-hidden flex flex-col"
          >
            <div className="border-b p-4 bg-[#0A0A0A] flex justify-between items-center">
              <div>
                <h4 className="font-semibold text-white">{run.runNumber}</h4>
                <p className="text-xs text-[#718096]">
                  {new Date(run.runDate).toLocaleDateString()}
                </p>
              </div>
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                  run.status === "approved"
                    ? "bg-green-950/20 text-green-800"
                    : run.status === "processing"
                      ? "bg-blue-100 text-blue-800"
                      : "bg-yellow-100 text-yellow-800"
                }`}
              >
                {run.status.toUpperCase()}
              </span>
            </div>
            <div className="p-4 flex-1">
              <p className="text-sm font-medium text-[#E1E1E1] mb-1">
                {run.title}
              </p>
              <p className="text-xs text-[#718096] mb-4">
                {run.totalItems} Items • {run.paymentMethod}
              </p>
              <h3 className="text-2xl font-bold text-white">
                {formatCurrency(Number(run.totalAmount))}
              </h3>
            </div>
            <div className="border-t p-4 bg-[#0A0A0A] flex justify-end gap-2">
              {run.status === "draft" && (
                <button
                  onClick={() => approveMutation.mutate(run.id)}
                  disabled={approveMutation.isPending}
                  className="inline-flex items-center text-sm font-medium text-[#A68B5B] hover:text-blue-500"
                >
                  <CheckCircle2 className="mr-1 h-4 w-4" /> Approve
                </button>
              )}
              {run.status === "approved" && (
                <button
                  onClick={() => processMutation.mutate(run.id)}
                  disabled={processMutation.isPending}
                  className="inline-flex items-center text-sm font-medium text-green-400 hover:text-green-500"
                >
                  <Printer className="mr-1 h-4 w-4" /> Print Checks
                </button>
              )}
              {run.status === "processing" && (
                <span className="inline-flex items-center text-sm font-medium text-[#718096]">
                  <PlayCircle className="mr-1 h-4 w-4" /> Processing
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

      <div className="rounded-lg border bg-[#111111] shadow-sm mt-8">
        <div className="border-b px-6 py-4">
          <h3 className="text-lg font-medium">Pending Payables Queue</h3>
          <p className="text-sm text-[#718096]">
            Approved items waiting to be added to a check run
          </p>
        </div>
        <div className="p-6">
          {pendingPayables?.data && pendingPayables.data.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[#1A1A1A]">
                <thead>
                  <tr>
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
                  {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                  {pendingPayables.data.map((item: any) => (
                    <tr key={item.sourceId}>
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-white">
                        {item.payeeName}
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
                  ))}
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
    </div>
  );
}
