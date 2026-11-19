import { useState, useEffect } from "react";
import { format } from "date-fns";
import {
  FileText,
  Download,
  CheckCircle,
  RefreshCcw,
  Eye,
  Plus,
  Trash2,
  DollarSign,
} from "lucide-react";
import { formatCurrency, type PaymentApplication } from "@pillar/shared";
import { PageHeader } from "@/components/ui/PageHeader";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { PaymentApplicationAPI } from "@/lib/api";
import { usePaymentApplications } from "@/features/finance/hooks/usePaymentApplications";

interface DraftLineItem {
  budgetItemId?: string;
  description: string;
  scheduledValue: number;
  workCompletedFromPrevious: number;
  workCompletedThisPeriod: number;
  materialsPresentlyStored: number;
}

export function PaymentApplicationsPage() {
  const {
    projectId,
    isCreating,
    setIsCreating,
    isLoading,
    applications,
    createMutation,
    updateStatusMutation,
    payMutation,
  } = usePaymentApplications();

  const [selectedApp, setSelectedApp] = useState<PaymentApplication | null>(
    null,
  );
  const [payingApp, setPayingApp] = useState<PaymentApplication | null>(null);
  const [payMethod, setPayMethod] = useState<
    "check" | "ach" | "wire" | "credit_card" | "other"
  >("check");
  const [payReference, setPayReference] = useState("");
  const [payDate, setPayDate] = useState(
    new Date().toISOString().split("T")[0],
  );
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payNotes, setPayNotes] = useState("");

  // Form State for Application Creation
  const [appNumber, setAppNumber] = useState(1);
  const [periodStart, setPeriodStart] = useState("");
  const [periodEnd, setPeriodEnd] = useState("");
  const [dateOfApp, setDateOfApp] = useState(
    new Date().toISOString().split("T")[0],
  );
  const [retainagePct, setRetainagePct] = useState(10);
  const [lineItems, setLineItems] = useState<DraftLineItem[]>([]);

  useEffect(() => {
    if (isCreating && projectId) {
      PaymentApplicationAPI.seedNext(projectId)
        .then((res) => {
          const data = res.data;
          setAppNumber(data.applicationNumber);
          setPeriodStart(
            data.periodStart ? data.periodStart.split("T")[0] : "",
          );
          setPeriodEnd(data.periodEnd ? data.periodEnd.split("T")[0] : "");
          setDateOfApp(
            data.dateOfApplication
              ? data.dateOfApplication.split("T")[0]
              : new Date().toISOString().split("T")[0],
          );
          setRetainagePct(data.retainagePercentage || 10);
          setLineItems(
            data.lineItems?.map((li) => ({
              budgetItemId: li.budgetItemId || undefined,
              description: li.description || "",
              scheduledValue: Number(li.scheduledValue || 0),
              workCompletedFromPrevious: Number(
                li.workCompletedFromPrevious || 0,
              ),
              workCompletedThisPeriod: Number(li.workCompletedThisPeriod || 0),
              materialsPresentlyStored: Number(
                li.materialsPresentlyStored || 0,
              ),
            })) || [],
          );
        })
        .catch((err) => console.error("Error seeding next application", err));
    }
  }, [isCreating, projectId]);

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center">
        <LoadingSpinner />
      </div>
    );
  }

  // Calculations for live preview
  const totalCompleted = lineItems.reduce(
    (acc, li) =>
      acc +
      li.workCompletedFromPrevious +
      li.workCompletedThisPeriod +
      li.materialsPresentlyStored,
    0,
  );
  const totalRetainage = totalCompleted * (retainagePct / 100);
  const totalEarnedLessRetainage = totalCompleted - totalRetainage;

  const handleUpdateLineItem = (
    index: number,
    field: keyof DraftLineItem,
    val: string | number,
  ) => {
    setLineItems((prev) => {
      const copy = [...prev];
      const target = { ...copy[index] };
      if (field === "description") {
        target.description = String(val);
      } else {
        const numVal = typeof val === "string" ? parseFloat(val) || 0 : val;
        if (field === "scheduledValue") target.scheduledValue = numVal;
        else if (field === "workCompletedFromPrevious")
          target.workCompletedFromPrevious = numVal;
        else if (field === "workCompletedThisPeriod")
          target.workCompletedThisPeriod = numVal;
        else if (field === "materialsPresentlyStored")
          target.materialsPresentlyStored = numVal;
        else if (field === "budgetItemId") target.budgetItemId = String(val);
      }
      copy[index] = target;
      return copy;
    });
  };

  const handleAddLineItem = () => {
    setLineItems((prev) => [
      ...prev,
      {
        description: "New Work Scope",
        scheduledValue: 0,
        workCompletedFromPrevious: 0,
        workCompletedThisPeriod: 0,
        materialsPresentlyStored: 0,
      },
    ]);
  };

  const handleRemoveLineItem = (index: number) => {
    setLineItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmitCreate = (e: React.FormEvent) => {
    e.preventDefault();
    createMutation.mutate({
      projectId: projectId!,
      applicationNumber: appNumber,
      periodStart: new Date(periodStart).toISOString(),
      periodEnd: new Date(periodEnd).toISOString(),
      dateOfApplication: new Date(dateOfApp).toISOString(),
      retainagePercentage: retainagePct,
      lineItems,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payment Applications"
        description="Manage AIA G702/G703 payment applications for this project."
        actions={
          <button
            onClick={() => setIsCreating(true)}
            className="inline-flex items-center rounded-md bg-[#A68B5B] px-3 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#8E7548] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            <Plus className="h-4 w-4 mr-1.5" /> Create Application
          </button>
        }
      />

      <div className="rounded-lg border bg-[#111111] shadow-sm overflow-hidden">
        {applications.length === 0 ? (
          <div className="p-12 text-center text-sm text-[#718096]">
            No payment applications found for this project.
          </div>
        ) : (
          <table className="min-w-full divide-y divide-gray-800">
            <thead className="bg-[#0A0A0A]">
              <tr>
                <th
                  scope="col"
                  className="px-6 py-3 text-left text-sm font-semibold text-white"
                >
                  Application #
                </th>
                <th
                  scope="col"
                  className="px-6 py-3 text-left text-sm font-semibold text-white"
                >
                  Period
                </th>
                <th
                  scope="col"
                  className="px-6 py-3 text-right text-sm font-semibold text-white"
                >
                  Total Earned
                </th>
                <th
                  scope="col"
                  className="px-6 py-3 text-right text-sm font-semibold text-white"
                >
                  Retainage
                </th>
                <th
                  scope="col"
                  className="px-6 py-3 text-right text-sm font-semibold text-white"
                >
                  Payment Due
                </th>
                <th
                  scope="col"
                  className="px-6 py-3 text-left text-sm font-semibold text-white"
                >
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
                    {format(new Date(app.periodStart), "MMM d, yyyy")} -{" "}
                    {format(new Date(app.periodEnd), "MMM d, yyyy")}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-sm text-right text-white">
                    {formatCurrency(
                      app.totalEarnedLessRetainage + app.totalRetainage,
                    )}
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
                          ? "bg-green-950/40 text-green-400 ring-green-600/20"
                          : app.status === "submitted"
                            ? "bg-blue-950/40 text-blue-400 ring-blue-600/20"
                            : app.status === "paid"
                              ? "bg-[#0A0A0A] text-[#E1E1E1] ring-gray-600/20"
                              : "bg-yellow-950/40 text-yellow-400 ring-yellow-600/20"
                      }`}
                    >
                      {app.status.charAt(0).toUpperCase() + app.status.slice(1)}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-right text-sm font-medium">
                    <div className="flex items-center justify-end space-x-3">
                      <button
                        onClick={() => setSelectedApp(app)}
                        className="text-[#718096] hover:text-white flex items-center"
                        title="View Details"
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                      {app.status === "draft" && (
                        <button
                          onClick={() =>
                            updateStatusMutation.mutate({
                              id: app.id,
                              status: "submitted",
                            })
                          }
                          className="text-[#A68B5B] hover:text-[#8E7548] flex items-center"
                          title="Submit"
                        >
                          <RefreshCcw className="h-4 w-4" />
                        </button>
                      )}
                      {app.status === "submitted" && (
                        <button
                          onClick={() =>
                            updateStatusMutation.mutate({
                              id: app.id,
                              status: "approved",
                            })
                          }
                          className="text-green-400 hover:text-green-300 flex items-center"
                          title="Approve"
                        >
                          <CheckCircle className="h-4 w-4" />
                        </button>
                      )}
                      {app.status === "approved" && (
                        <button
                          onClick={() => {
                            setPayingApp(app);
                            setPayAmount(app.currentPaymentDue);
                            setPayReference("");
                            setPayMethod("check");
                            setPayDate(new Date().toISOString().split("T")[0]);
                            setPayNotes("");
                          }}
                          className="text-emerald-400 hover:text-emerald-300 flex items-center"
                          title="Record Payment"
                        >
                          <DollarSign className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        onClick={() =>
                          PaymentApplicationAPI.downloadPdf(app.id)
                        }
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

      {/* Create Application Modal */}
      {isCreating && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto overflow-x-hidden bg-black/70 p-4">
          <div className="relative w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-lg bg-[#111111] p-6 shadow-xl border border-gray-800 text-white">
            <h3 className="mb-4 text-xl font-bold text-white">
              Create Payment Application #{appNumber} (G702/G703)
            </h3>

            <form onSubmit={handleSubmitCreate} className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#718096]">
                    Application #
                  </label>
                  <input
                    type="number"
                    value={appNumber}
                    onChange={(e) =>
                      setAppNumber(parseInt(e.target.value) || 1)
                    }
                    className="mt-1 w-full rounded border border-gray-700 bg-[#0A0A0A] px-3 py-2 text-sm text-white"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#718096]">
                    Period Start
                  </label>
                  <input
                    type="date"
                    value={periodStart}
                    onChange={(e) => setPeriodStart(e.target.value)}
                    className="mt-1 w-full rounded border border-gray-700 bg-[#0A0A0A] px-3 py-2 text-sm text-white"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#718096]">
                    Period End
                  </label>
                  <input
                    type="date"
                    value={periodEnd}
                    onChange={(e) => setPeriodEnd(e.target.value)}
                    className="mt-1 w-full rounded border border-gray-700 bg-[#0A0A0A] px-3 py-2 text-sm text-white"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#718096]">
                    Retainage %
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={retainagePct}
                    onChange={(e) =>
                      setRetainagePct(parseFloat(e.target.value) || 0)
                    }
                    className="mt-1 w-full rounded border border-gray-700 bg-[#0A0A0A] px-3 py-2 text-sm text-white"
                    required
                  />
                </div>
              </div>

              {/* Live G702 Macro Summary Card */}
              <div className="rounded border border-gray-800 bg-[#0A0A0A] p-4 text-xs space-y-2">
                <div className="flex justify-between">
                  <span className="text-[#718096]">
                    Total Completed & Stored To Date:
                  </span>
                  <span className="font-semibold text-white">
                    {formatCurrency(totalCompleted)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#718096]">
                    Retainage ({retainagePct}%):
                  </span>
                  <span className="font-semibold text-red-400">
                    -{formatCurrency(totalRetainage)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-gray-800 pt-2 font-bold text-sm">
                  <span>Total Earned Less Retainage:</span>
                  <span className="text-green-400">
                    {formatCurrency(totalEarnedLessRetainage)}
                  </span>
                </div>
              </div>

              {/* G703 Line Item Continuation Sheet */}
              <div>
                <div className="flex justify-between items-center mb-2">
                  <h4 className="text-sm font-semibold text-white">
                    G703 Schedule of Values & Progress
                  </h4>
                  <button
                    type="button"
                    onClick={handleAddLineItem}
                    className="inline-flex items-center rounded bg-gray-800 px-2 py-1 text-xs text-white hover:bg-gray-700"
                  >
                    <Plus className="h-3 w-3 mr-1" /> Add Line
                  </button>
                </div>

                <div className="overflow-x-auto rounded border border-gray-800">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#0A0A0A] text-[#718096]">
                      <tr>
                        <th className="p-2">Description</th>
                        <th className="p-2 w-28 text-right">Scheduled Val</th>
                        <th className="p-2 w-28 text-right">Prev Completed</th>
                        <th className="p-2 w-28 text-right">This Period</th>
                        <th className="p-2 w-28 text-right">Stored Mat</th>
                        <th className="p-2 w-8"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-800 bg-[#111111]">
                      {lineItems.map((li, idx) => (
                        <tr key={idx}>
                          <td className="p-2">
                            <input
                              type="text"
                              value={li.description}
                              onChange={(e) =>
                                handleUpdateLineItem(
                                  idx,
                                  "description",
                                  e.target.value,
                                )
                              }
                              className="w-full rounded border border-gray-800 bg-[#0A0A0A] px-2 py-1 text-xs text-white"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="number"
                              value={li.scheduledValue}
                              onChange={(e) =>
                                handleUpdateLineItem(
                                  idx,
                                  "scheduledValue",
                                  e.target.value,
                                )
                              }
                              className="w-full text-right rounded border border-gray-800 bg-[#0A0A0A] px-2 py-1 text-xs text-white"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="number"
                              value={li.workCompletedFromPrevious}
                              onChange={(e) =>
                                handleUpdateLineItem(
                                  idx,
                                  "workCompletedFromPrevious",
                                  e.target.value,
                                )
                              }
                              className="w-full text-right rounded border border-gray-800 bg-[#0A0A0A] px-2 py-1 text-xs text-white"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="number"
                              value={li.workCompletedThisPeriod}
                              onChange={(e) =>
                                handleUpdateLineItem(
                                  idx,
                                  "workCompletedThisPeriod",
                                  e.target.value,
                                )
                              }
                              className="w-full text-right rounded border border-gray-800 bg-[#0A0A0A] px-2 py-1 text-xs text-green-400"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="number"
                              value={li.materialsPresentlyStored}
                              onChange={(e) =>
                                handleUpdateLineItem(
                                  idx,
                                  "materialsPresentlyStored",
                                  e.target.value,
                                )
                              }
                              className="w-full text-right rounded border border-gray-800 bg-[#0A0A0A] px-2 py-1 text-xs text-white"
                            />
                          </td>
                          <td className="p-2 text-center">
                            <button
                              type="button"
                              onClick={() => handleRemoveLineItem(idx)}
                              className="text-red-400 hover:text-red-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-gray-800">
                <button
                  type="button"
                  onClick={() => setIsCreating(false)}
                  className="rounded px-4 py-2 text-xs font-medium text-white hover:bg-gray-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="rounded bg-[#A68B5B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#8E7548] disabled:opacity-50"
                >
                  {createMutation.isPending
                    ? "Creating..."
                    : "Save Application"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Detail View Modal */}
      {selectedApp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto overflow-x-hidden bg-black/70 p-4">
          <div className="relative w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-lg bg-[#111111] p-6 shadow-xl border border-gray-800 text-white space-y-4">
            <div className="flex justify-between items-center border-b border-gray-800 pb-3">
              <h3 className="text-lg font-bold">
                Application #{selectedApp.applicationNumber} Summary
              </h3>
              <button
                onClick={() => setSelectedApp(null)}
                className="text-[#718096] hover:text-white"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <span className="text-[#718096]">Original Contract Sum:</span>
                <p className="font-semibold">
                  {formatCurrency(selectedApp.originalContractSum)}
                </p>
              </div>
              <div>
                <span className="text-[#718096]">Contract Sum To Date:</span>
                <p className="font-semibold">
                  {formatCurrency(selectedApp.contractSumToDate)}
                </p>
              </div>
              <div>
                <span className="text-[#718096]">
                  Total Completed & Stored:
                </span>
                <p className="font-semibold">
                  {formatCurrency(selectedApp.totalCompletedAndStored)}
                </p>
              </div>
              <div>
                <span className="text-[#718096]">
                  Total Retainage ({selectedApp.retainagePercentage}%):
                </span>
                <p className="font-semibold text-red-400">
                  -{formatCurrency(selectedApp.totalRetainage)}
                </p>
              </div>
              <div>
                <span className="text-[#718096]">
                  Less Previous Certificates:
                </span>
                <p className="font-semibold">
                  {formatCurrency(selectedApp.lessPreviousCertificates)}
                </p>
              </div>
              <div>
                <span className="text-[#718096]">Current Payment Due:</span>
                <p className="font-semibold text-green-400">
                  {formatCurrency(selectedApp.currentPaymentDue)}
                </p>
              </div>
            </div>

            {selectedApp.lineItems && selectedApp.lineItems.length > 0 && (
              <div className="pt-2">
                <h4 className="text-xs font-semibold mb-2">
                  Line Item Breakdown ({selectedApp.lineItems.length})
                </h4>
                <div className="overflow-x-auto rounded border border-gray-800 max-h-48 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#0A0A0A] text-[#718096]">
                      <tr>
                        <th className="p-2">Description</th>
                        <th className="p-2 text-right">Scheduled</th>
                        <th className="p-2 text-right">Total Completed</th>
                        <th className="p-2 text-right">% Comp</th>
                        <th className="p-2 text-right">Retainage</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-800">
                      {selectedApp.lineItems.map((li) => (
                        <tr key={li.id}>
                          <td className="p-2 text-white">{li.description}</td>
                          <td className="p-2 text-right text-white">
                            {formatCurrency(li.scheduledValue)}
                          </td>
                          <td className="p-2 text-right text-white">
                            {formatCurrency(li.totalCompletedAndStored)}
                          </td>
                          <td className="p-2 text-right text-blue-400">
                            {li.percentageComplete?.toFixed(1)}%
                          </td>
                          <td className="p-2 text-right text-red-400">
                            {formatCurrency(li.retainage)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="flex justify-end pt-4 border-t border-gray-800">
              <button
                onClick={() => setSelectedApp(null)}
                className="rounded bg-gray-800 px-4 py-2 text-xs text-white hover:bg-gray-700"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Record Payment Modal (FIN-03) */}
      {payingApp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto overflow-x-hidden bg-black/70 p-4">
          <div className="relative w-full max-w-lg rounded-lg bg-[#111111] p-6 shadow-xl border border-gray-800 text-white">
            <h3 className="mb-2 text-xl font-bold text-white flex items-center gap-2">
              <DollarSign className="h-5 w-5 text-emerald-400" />
              Record Payment — App #{payingApp.applicationNumber}
            </h3>
            <p className="mb-4 text-xs text-[#718096]">
              Record payment disbursement for Application #
              {payingApp.applicationNumber}. This posts a disbursement debit to
              the general ledger and triggers an unconditional progress lien
              waiver.
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!payReference.trim()) return;
                payMutation.mutate(
                  {
                    id: payingApp.id,
                    data: {
                      paymentMethod: payMethod,
                      paymentReference: payReference.trim(),
                      paymentDate: new Date(payDate).toISOString(),
                      amount: payAmount > 0 ? payAmount : undefined,
                      notes: payNotes.trim() || undefined,
                    },
                  },
                  {
                    onSuccess: () => setPayingApp(null),
                  },
                );
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-xs font-medium text-[#718096] mb-1">
                  Payment Method
                </label>
                <select
                  value={payMethod}
                  onChange={(e) =>
                    setPayMethod(
                      e.target.value as
                        | "check"
                        | "ach"
                        | "wire"
                        | "credit_card"
                        | "other",
                    )
                  }
                  className="w-full rounded bg-[#1A1A1A] border border-gray-700 p-2 text-sm text-white focus:border-[#A68B5B] focus:outline-none"
                >
                  <option value="check">Check</option>
                  <option value="ach">ACH Transfer</option>
                  <option value="wire">Wire Transfer</option>
                  <option value="credit_card">Credit Card</option>
                  <option value="other">Other</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#718096] mb-1">
                  Reference / Check Number *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. CHK-1004 or ACH-884920"
                  value={payReference}
                  onChange={(e) => setPayReference(e.target.value)}
                  className="w-full rounded bg-[#1A1A1A] border border-gray-700 p-2 text-sm text-white focus:border-[#A68B5B] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#718096] mb-1">
                    Payment Date
                  </label>
                  <input
                    type="date"
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full rounded bg-[#1A1A1A] border border-gray-700 p-2 text-sm text-white focus:border-[#A68B5B] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#718096] mb-1">
                    Amount Paid ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={payAmount}
                    onChange={(e) =>
                      setPayAmount(parseFloat(e.target.value) || 0)
                    }
                    className="w-full rounded bg-[#1A1A1A] border border-gray-700 p-2 text-sm text-white focus:border-[#A68B5B] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#718096] mb-1">
                  Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. Cleared through operating account"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  className="w-full rounded bg-[#1A1A1A] border border-gray-700 p-2 text-sm text-white focus:border-[#A68B5B] focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-gray-800">
                <button
                  type="button"
                  onClick={() => setPayingApp(null)}
                  className="rounded bg-gray-800 px-4 py-2 text-xs text-white hover:bg-gray-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={payMutation.isPending || !payReference.trim()}
                  className="rounded bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  {payMutation.isPending ? "Recording..." : "Confirm Payment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
