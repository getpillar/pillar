import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { PaymentApplicationAPI } from "@/lib/api";
import { PageHeader } from "@/components/ui/PageHeader";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { FileText, Download, CheckCircle, RefreshCcw } from "lucide-react";
import { format } from "date-fns";

export function PaymentApplicationsPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();

  const [isCreating, setIsCreating] = useState(false);

  const { data: appsData, isLoading } = useQuery({
    queryKey: ["payment-applications", projectId],
    queryFn: () => PaymentApplicationAPI.getForProject(projectId!),
    enabled: !!projectId,
  });

  const updateStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string, status: "draft" | "submitted" | "approved" | "paid" }) => 
      PaymentApplicationAPI.updateStatus(id, { status }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["payment-applications", projectId] });
    }
  });

  if (isLoading) {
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

  const applications = appsData?.data || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payment Applications"
        description="Manage AIA G702/G703 payment applications for this project."
        actions={
          <button
            onClick={() => setIsCreating(true)}
            className="inline-flex items-center rounded-md bg-[#A68B5B] px-3 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-950/400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Create Application
          </button>
        }
      />

      <div className="rounded-lg border bg-[#111111] shadow-sm overflow-hidden">
        {applications.length === 0 ? (
          <div className="p-12 text-center text-sm text-[#718096]">
            No payment applications found for this project.
          </div>
        ) : (
          <table className="min-w-full divide-y divide-gray-300">
            <thead className="bg-[#0A0A0A]">
              <tr>
                <th scope="col" className="px-6 py-3 text-left text-sm font-semibold text-white">
                  Application #
                </th>
                <th scope="col" className="px-6 py-3 text-left text-sm font-semibold text-white">
                  Period
                </th>
                <th scope="col" className="px-6 py-3 text-right text-sm font-semibold text-white">
                  Total Earned
                </th>
                <th scope="col" className="px-6 py-3 text-right text-sm font-semibold text-white">
                  Retainage
                </th>
                <th scope="col" className="px-6 py-3 text-right text-sm font-semibold text-white">
                  Payment Due
                </th>
                <th scope="col" className="px-6 py-3 text-left text-sm font-semibold text-white">
                  Status
                </th>
                <th scope="col" className="relative px-6 py-3">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A1A1A] bg-[#111111]">
              {applications.map((app) => (
                <tr key={app.id}>
                  <td className="whitespace-nowrap px-6 py-4 text-sm font-medium text-white">
                    <div className="flex items-center">
                      <FileText className="h-5 w-5 text-[#4A5568] mr-2" />
                      App No. {app.applicationNumber}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-sm text-[#718096]">
                    {format(new Date(app.periodStart), "MMM d, yyyy")} - {format(new Date(app.periodEnd), "MMM d, yyyy")}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-sm text-right text-white">
                    {formatCurrency(app.totalEarnedLessRetainage + app.totalRetainage)}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-sm text-right text-red-400">
                    -{formatCurrency(app.totalRetainage)}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-sm font-semibold text-right text-green-400">
                    {formatCurrency(app.currentPaymentDue)}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-sm">
                    <span
                      className={`inline-flex items-center rounded-md px-2 py-1 text-xs font-medium ring-1 ring-inset ${
                        app.status === "approved"
                          ? "bg-green-50 text-green-400 ring-green-600/20"
                          : app.status === "submitted"
                          ? "bg-blue-950/40 text-[#8E7548] ring-blue-600/20"
                          : app.status === "paid"
                          ? "bg-[#0A0A0A] text-[#E1E1E1] ring-gray-600/20"
                          : "bg-yellow-50 text-yellow-800 ring-yellow-600/20"
                      }`}
                    >
                      {app.status.charAt(0).toUpperCase() + app.status.slice(1)}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-right text-sm font-medium">
                    <div className="flex items-center justify-end space-x-3">
                      {app.status === "draft" && (
                        <button
                          onClick={() => updateStatusMutation.mutate({ id: app.id, status: "submitted" })}
                          className="text-[#A68B5B] hover:text-blue-900 flex items-center"
                          title="Submit"
                        >
                          <RefreshCcw className="h-4 w-4" />
                        </button>
                      )}
                      {app.status === "submitted" && (
                        <button
                          onClick={() => updateStatusMutation.mutate({ id: app.id, status: "approved" })}
                          className="text-green-400 hover:text-green-900 flex items-center"
                          title="Approve"
                        >
                          <CheckCircle className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        onClick={() => PaymentApplicationAPI.downloadPdf(app.id)}
                        className="text-[#718096] hover:text-white flex items-center"
                        title="Download PDF"
                      >
                        <Download className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {isCreating && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto overflow-x-hidden bg-gray-900/50 p-4">
          <div className="relative w-full max-w-2xl rounded-lg bg-[#111111] p-6 shadow-xl">
            <h3 className="mb-4 text-lg font-semibold text-white">
              Create Payment Application
            </h3>
            <div className="mb-4 text-sm text-[#718096]">
              [Form functionality to be implemented. Please use the API directly for testing line item aggregation.]
            </div>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setIsCreating(false)}
                className="rounded-md px-3 py-2 text-sm font-semibold text-white hover:bg-[#0A0A0A]"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
