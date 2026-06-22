import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Calculator, MapPin, CalendarDays, User } from "lucide-react";
import { perDiemApi } from "@/lib/api";
import { PageHeader } from "@/components/ui/PageHeader";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { PerDiemRecordDTO } from "@pillar/shared";

function formatCurrency(amount: number | string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(Number(amount));
}

export function PerDiemPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();
  const [zipCode, setZipCode] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  // Use a hardcoded project ID if not provided in URL
  const activeProjectId = projectId || "00000000-0000-0000-0000-000000000000";

  const { data: records, isLoading: recordsLoading } = useQuery({
    queryKey: ["per-diem", activeProjectId],
    queryFn: () => perDiemApi.getRecords(activeProjectId),
  });

  const calculateMutation = useMutation({
    mutationFn: perDiemApi.calculate,
  });

  const createMutation = useMutation({
    mutationFn: perDiemApi.createRecord,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["per-diem", activeProjectId],
      });
      calculateMutation.reset();
    },
  });

  const approveMutation = useMutation({
    mutationFn: perDiemApi.approveRecord,
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: ["per-diem", activeProjectId],
      }),
  });

  const handleCalculate = (e: React.FormEvent) => {
    e.preventDefault();
    calculateMutation.mutate({
      jobSiteZip: zipCode,
      startDate,
      endDate,
    });
  };

  const handleCreate = () => {
    createMutation.mutate({
      projectId: activeProjectId,
      workerId: "00000000-0000-0000-0000-000000000001", // Demo worker
      startDate,
      endDate,
      jobSiteZip: zipCode,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Per Diem Calculator"
        description="Calculate and track out-of-town worker per diem using GSA rates"
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Calculator Form */}
        <div className="lg:col-span-1 space-y-6">
          <div className="rounded-lg border bg-white shadow-sm overflow-hidden">
            <div className="border-b px-6 py-4 bg-gray-50">
              <h3 className="text-lg font-medium flex items-center">
                <Calculator className="mr-2 h-5 w-5 text-gray-500" /> New
                Calculation
              </h3>
            </div>
            <div className="p-6">
              <form onSubmit={handleCalculate} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    Worker
                  </label>
                  <div className="mt-1 relative rounded-md shadow-sm">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <User className="h-4 w-4 text-gray-400" />
                    </div>
                    <select className="focus:ring-blue-500 focus:border-blue-500 block w-full pl-10 sm:text-sm border-gray-300 rounded-md">
                      <option>John Doe (Foreman)</option>
                      <option>Jane Smith (Electrician)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    Job Site ZIP Code
                  </label>
                  <div className="mt-1 relative rounded-md shadow-sm">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <MapPin className="h-4 w-4 text-gray-400" />
                    </div>
                    <input
                      type="text"
                      required
                      value={zipCode}
                      onChange={(e) => setZipCode(e.target.value)}
                      className="focus:ring-blue-500 focus:border-blue-500 block w-full pl-10 sm:text-sm border-gray-300 rounded-md"
                      placeholder="e.g. 10001"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700">
                      Start Date
                    </label>
                    <div className="mt-1 relative rounded-md shadow-sm">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                        <CalendarDays className="h-4 w-4 text-gray-400" />
                      </div>
                      <input
                        type="date"
                        required
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="focus:ring-blue-500 focus:border-blue-500 block w-full pl-10 sm:text-sm border-gray-300 rounded-md"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700">
                      End Date
                    </label>
                    <div className="mt-1 relative rounded-md shadow-sm">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                        <CalendarDays className="h-4 w-4 text-gray-400" />
                      </div>
                      <input
                        type="date"
                        required
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        className="focus:ring-blue-500 focus:border-blue-500 block w-full pl-10 sm:text-sm border-gray-300 rounded-md"
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-4">
                  <button
                    type="submit"
                    disabled={calculateMutation.isPending}
                    className="w-full flex justify-center py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
                  >
                    {calculateMutation.isPending
                      ? "Calculating..."
                      : "Calculate Rates"}
                  </button>
                </div>
              </form>

              {/* Preview Result */}
              {calculateMutation.data && (
                <div className="mt-6 pt-6 border-t">
                  <h4 className="text-sm font-medium text-gray-900 mb-4">
                    GSA Calculation Preview
                  </h4>
                  <div className="bg-gray-50 rounded-md p-4 space-y-3 text-sm">
                    <div className="flex justify-between">
                      <span className="text-gray-500">Location:</span>
                      <span className="font-medium">
                        {calculateMutation.data.data.rate.city},{" "}
                        {calculateMutation.data.data.rate.state}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-500">Total Days:</span>
                      <span className="font-medium">
                        {calculateMutation.data.data.totalDays}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-500">Lodging Total:</span>
                      <span className="font-medium">
                        {formatCurrency(
                          calculateMutation.data.data.totalLodging,
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-500">M&IE Total:</span>
                      <span className="font-medium">
                        {formatCurrency(calculateMutation.data.data.totalMeals)}
                      </span>
                    </div>
                    <div className="pt-3 border-t flex justify-between items-center mt-2">
                      <span className="font-semibold text-gray-900">
                        Grand Total:
                      </span>
                      <span className="text-lg font-bold text-blue-600">
                        {formatCurrency(
                          calculateMutation.data.data.totalAmount,
                        )}
                      </span>
                    </div>
                  </div>

                  <button
                    onClick={handleCreate}
                    disabled={createMutation.isPending}
                    className="mt-4 w-full flex justify-center py-2 px-4 border border-green-600 rounded-md shadow-sm text-sm font-medium text-green-600 hover:bg-green-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-green-500"
                  >
                    {createMutation.isPending
                      ? "Saving..."
                      : "Save Record to Project"}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Records Table */}
        <div className="lg:col-span-2">
          <div className="rounded-lg border bg-white shadow-sm h-full">
            <div className="border-b px-6 py-4 flex justify-between items-center">
              <h3 className="text-lg font-medium">Project Per Diem History</h3>
            </div>

            {recordsLoading ? (
              <div className="p-12">
                <LoadingSpinner />
              </div>
            ) : records?.data?.length === 0 ? (
              <div className="p-12 text-center text-gray-500">
                No per diem records for this project.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Worker
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Dates
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Location
                      </th>
                      <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Total
                      </th>
                      <th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {records?.data?.map((record: PerDiemRecordDTO) => (
                      <tr key={record.id} className="hover:bg-gray-50">
                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                          Worker {record.workerId.slice(0, 4)}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          {new Date(record.startDate).toLocaleDateString()} -{" "}
                          {new Date(record.endDate).toLocaleDateString()}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          {record.city}, {record.state}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-right font-medium text-gray-900">
                          {formatCurrency(record.totalAmount)}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-center text-sm">
                          {record.status === "calculated" ||
                          record.status === "submitted" ? (
                            <button
                              onClick={() => approveMutation.mutate(record.id)}
                              className="inline-flex items-center rounded-full bg-yellow-100 px-2.5 py-0.5 text-xs font-medium text-yellow-800 hover:bg-yellow-200"
                            >
                              Approve
                            </button>
                          ) : (
                            <span className="inline-flex items-center rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-medium text-green-800">
                              {record.status.toUpperCase()}
                            </span>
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
      </div>
    </div>
  );
}
