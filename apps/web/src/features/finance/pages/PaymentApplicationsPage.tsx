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
            className="inline-flex items-center rounded-md bg-blue-600 px-3 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Create Application
          </button>
        }
      />

      <div className="rounded-lg border bg-white shadow-sm overflow-hidden">
        {applications.length === 0 ? (
          <div className="p-12 text-center text-sm text-gray-500">
            No payment applications found for this project.
          </div>
        ) : (
          <table className="min-w-full divide-y divide-gray-300">
            <thead className="bg-gray-50">
              <tr>
                <th scope="col" className="px-6 py-3 text-left text-sm font-semibold text-gray-900">
                  Application #
                </th>
                <th scope="col" className="px-6 py-3 text-left text-sm font-semibold text-gray-900">
                  Period
                </th>
                <th scope="col" className="px-6 py-3 text-right text-sm font-semibold text-gray-900">
                  Total Earned
                </th>
                <th scope="col" className="px-6 py-3 text-right text-sm font-semibold text-gray-900">
                  Retainage
                </th>
                <th scope="col" className="px-6 py-3 text-right text-sm font-semibold text-gray-900">
                  Payment Due
                </th>
                <th scope="col" className="px-6 py-3 text-left text-sm font-semibold text-gray-900">
                  Status
                </th>
                <th scope="col" className="relative px-6 py-3">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 bg-white">
              {applications.map((app) => (
                <tr key={app.id}>
                  <td className="whitespace-nowrap px-6 py-4 text-sm font-medium text-gray-900">
                    <div className="flex items-center">
                      <FileText className="h-5 w-5 text-gray-400 mr-2" />
                      App No. {app.applicationNumber}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-sm text-gray-500">
                    {format(new Date(app.periodStart), "MMM d, yyyy")} - {format(new Date(app.periodEnd), "MMM d, yyyy")}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-sm text-right text-gray-900">
                    {formatCurrency(app.totalEarnedLessRetainage + app.totalRetainage)}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-sm text-right text-red-600">
                    -{formatCurrency(app.totalRetainage)}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-sm font-semibold text-right text-green-600">
                    {formatCurrency(app.currentPaymentDue)}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-sm">
                    <span
                      className={`inline-flex items-center rounded-md px-2 py-1 text-xs font-medium ring-1 ring-inset ${
                        app.status === "approved"
                          ? "bg-green-50 text-green-700 ring-green-600/20"
                          : app.status === "submitted"
                          ? "bg-blue-50 text-blue-700 ring-blue-600/20"
                          : app.status === "paid"
                          ? "bg-gray-50 text-gray-700 ring-gray-600/20"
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
                          className="text-blue-600 hover:text-blue-900 flex items-center"
                          title="Submit"
                        >
                          <RefreshCcw className="h-4 w-4" />
                        </button>
                      )}
                      {app.status === "submitted" && (
                        <button
                          onClick={() => updateStatusMutation.mutate({ id: app.id, status: "approved" })}
                          className="text-green-600 hover:text-green-900 flex items-center"
                          title="Approve"
                        >
                          <CheckCircle className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        onClick={() => PaymentApplicationAPI.downloadPdf(app.id)}
                        className="text-gray-500 hover:text-gray-900 flex items-center"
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
          <div className="relative w-full max-w-2xl rounded-lg bg-white p-6 shadow-xl">
            <h3 className="mb-4 text-lg font-semibold text-gray-900">
              Create Payment Application
            </h3>
            <div className="mb-4 text-sm text-gray-500">
              [Form functionality to be implemented. Please use the API directly for testing line item aggregation.]
            </div>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setIsCreating(false)}
                className="rounded-md px-3 py-2 text-sm font-semibold text-gray-900 hover:bg-gray-50"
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
