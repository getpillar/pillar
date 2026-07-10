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
          <div className="rounded-lg border bg-[#111111] shadow-sm overflow-hidden">
            <div className="border-b px-6 py-4 bg-[#0A0A0A]">
              <h3 className="text-lg font-medium flex items-center">
                <Calculator className="mr-2 h-5 w-5 text-[#718096]" /> New
                Calculation
              </h3>
            </div>
            <div className="p-6">
              <form onSubmit={handleCalculate} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-[#E1E1E1]">
                    Worker
                  </label>
                  <div className="mt-1 relative rounded-md shadow-sm">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <User className="h-4 w-4 text-[#4A5568]" />
                    </div>
                    <select className="focus:ring-blue-500 focus:border-blue-500 block w-full pl-10 sm:text-sm border-[#1A1A1A] rounded-md">
                      <option>John Doe (Foreman)</option>
                      <option>Jane Smith (Electrician)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-[#E1E1E1]">
                    Job Site ZIP Code
                  </label>
                  <div className="mt-1 relative rounded-md shadow-sm">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <MapPin className="h-4 w-4 text-[#4A5568]" />
                    </div>
                    <input
                      type="text"
                      required
                      value={zipCode}
                      onChange={(e) => setZipCode(e.target.value)}
                      className="focus:ring-blue-500 focus:border-blue-500 block w-full pl-10 sm:text-sm border-[#1A1A1A] rounded-md"
                      placeholder="e.g. 10001"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[#E1E1E1]">
                      Start Date
                    </label>
                    <div className="mt-1 relative rounded-md shadow-sm">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                        <CalendarDays className="h-4 w-4 text-[#4A5568]" />
                      </div>
                      <input
                        type="date"
                        required
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="focus:ring-blue-500 focus:border-blue-500 block w-full pl-10 sm:text-sm border-[#1A1A1A] rounded-md"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#E1E1E1]">
                      End Date
                    </label>
                    <div className="mt-1 relative rounded-md shadow-sm">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                        <CalendarDays className="h-4 w-4 text-[#4A5568]" />
                      </div>
                      <input
                        type="date"
                        required
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        className="focus:ring-blue-500 focus:border-blue-500 block w-full pl-10 sm:text-sm border-[#1A1A1A] rounded-md"
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-4">
                  <button
                    type="submit"
                    disabled={calculateMutation.isPending}
                    className="w-full flex justify-center py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-[#A68B5B] hover:bg-[#A68B5B]/90 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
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
                  <h4 className="text-sm font-medium text-white mb-4">
                    GSA Calculation Preview
                  </h4>
                  <div className="bg-[#0A0A0A] rounded-md p-4 space-y-3 text-sm">
                    <div className="flex justify-between">
                      <span className="text-[#718096]">Location:</span>
                      <span className="font-medium">
                        {
                          (
                            calculateMutation.data.data as unknown as {
                              rate: { city: string; state: string };
                              totalDays: number;
                              totalLodging: number;
                              totalMeals: number;
                              totalAmount: number;
                            }
                          ).rate.city
                        }
                        ,{" "}
                        {
                          (
                            calculateMutation.data.data as unknown as {
                              rate: { city: string; state: string };
                              totalDays: number;
                              totalLodging: number;
                              totalMeals: number;
                              totalAmount: number;
                            }
                          ).rate.state
                        }
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#718096]">Total Days:</span>
                      <span className="font-medium">
                        {
                          (
                            calculateMutation.data.data as unknown as {
                              rate: { city: string; state: string };
                              totalDays: number;
                              totalLodging: number;
                              totalMeals: number;
                              totalAmount: number;
                            }
                          ).totalDays
                        }
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#718096]">Lodging Total:</span>
                      <span className="font-medium">
                        {formatCurrency(
                          (
                            calculateMutation.data.data as unknown as {
                              rate: { city: string; state: string };
                              totalDays: number;
                              totalLodging: number;
                              totalMeals: number;
                              totalAmount: number;
                            }
                          ).totalLodging,
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#718096]">M&IE Total:</span>
                      <span className="font-medium">
                        {formatCurrency(
                          (
                            calculateMutation.data.data as unknown as {
                              rate: { city: string; state: string };
                              totalDays: number;
                              totalLodging: number;
                              totalMeals: number;
                              totalAmount: number;
                            }
                          ).totalMeals,
                        )}
                      </span>
                    </div>
                    <div className="pt-3 border-t flex justify-between items-center mt-2">
                      <span className="font-semibold text-white">
                        Grand Total:
                      </span>
                      <span className="text-lg font-bold text-[#A68B5B]">
                        {formatCurrency(
                          (
                            calculateMutation.data.data as unknown as {
                              rate: { city: string; state: string };
                              totalDays: number;
                              totalLodging: number;
                              totalMeals: number;
                              totalAmount: number;
                            }
                          ).totalAmount,
                        )}
                      </span>
                    </div>
                  </div>

                  <button
                    onClick={handleCreate}
                    disabled={createMutation.isPending}
                    className="mt-4 w-full flex justify-center py-2 px-4 border border-green-600 rounded-md shadow-sm text-sm font-medium text-green-400 hover:bg-green-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-green-500"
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
          <div className="rounded-lg border bg-[#111111] shadow-sm h-full">
            <div className="border-b px-6 py-4 flex justify-between items-center">
              <h3 className="text-lg font-medium">Project Per Diem History</h3>
            </div>

            {recordsLoading ? (
              <div className="p-12">
                <LoadingSpinner />
              </div>
            ) : records?.data?.length === 0 ? (
              <div className="p-12 text-center text-[#718096]">
                No per diem records for this project.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-[#1A1A1A]">
                  <thead className="bg-[#0A0A0A]">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-[#718096] uppercase tracking-wider">
                        Worker
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-[#718096] uppercase tracking-wider">
                        Dates
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-[#718096] uppercase tracking-wider">
                        Location
                      </th>
                      <th className="px-6 py-3 text-right text-xs font-medium text-[#718096] uppercase tracking-wider">
                        Total
                      </th>
                      <th className="px-6 py-3 text-center text-xs font-medium text-[#718096] uppercase tracking-wider">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody className="bg-[#111111] divide-y divide-[#1A1A1A]">
                    {records?.data?.map((record: PerDiemRecordDTO) => (
                      <tr key={record.id} className="hover:bg-[#0A0A0A]">
                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-white">
                          Worker {record.workerId.slice(0, 4)}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-[#718096]">
                          {new Date(record.startDate).toLocaleDateString()} -{" "}
                          {new Date(record.endDate).toLocaleDateString()}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-[#718096]">
                          {record.city}, {record.state}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-right font-medium text-white">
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
                            <span className="inline-flex items-center rounded-full bg-green-950/20 px-2.5 py-0.5 text-xs font-medium text-green-800">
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
