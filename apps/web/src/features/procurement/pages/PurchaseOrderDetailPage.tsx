import React, { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Plus,
  Check,
  Printer,
  Send,
  Box,
  XCircle,
  Clock,
} from "lucide-react";
import { purchaseOrderApi, threeWayMatchApi } from "@/lib/api/procurement.api";
import {
  formatCurrency,
  type VendorInvoice,
  type ReceivingDiscrepancy,
  type PurchaseOrderItem,
} from "@pillar/shared";
import { procurementKeys } from "@/lib/query-keys";
import { StatusBadge, LoadingSpinner } from "@/components/ui";
import { format } from "date-fns";
import { toast } from "sonner";
import { getErrorMessage } from "@/lib/utils";

const Card = ({
  children,
  className,
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={`bg-[#0A0A0A] border border-[#1A1A1A] ${className || ""}`}>
    {children}
  </div>
);
const CardContent = ({
  children,
  className,
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={`p-6 ${className || ""}`}>{children}</div>
);
const Button = ({
  children,
  className,
  variant,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: string;
  size?: string;
}) => (
  <button
    className={`inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium transition-colors disabled:opacity-50 ${variant === "outline" ? "border border-[#1A1A1A] text-white hover:bg-[#1A1A1A]" : "bg-[#A68B5B] text-black hover:bg-[#8A7048]"} ${className || ""}`}
    {...props}
  >
    {children}
  </button>
);
const Input = ({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) => (
  <input
    className={`w-full px-4 py-2 bg-transparent border border-[#1A1A1A] text-white text-sm placeholder:text-[#4A5568] focus:outline-none focus:border-[#A68B5B]/50 ${className || ""}`}
    {...props}
  />
);

const Modal = ({
  isOpen,
  onClose,
  title,
  children,
}: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) => {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-[#111111] rounded-lg shadow-xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex justify-between items-center p-4 border-b">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button
            onClick={onClose}
            className="text-[#718096] hover:text-[#E1E1E1]"
          >
            <XCircle className="w-5 h-5" />
          </button>
        </div>
        <div className="p-4 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
};

export function PurchaseOrderDetailPage() {
  const { projectId, poId } = useParams<{ projectId: string; poId: string }>();
  const queryClient = useQueryClient();
  const [isAddItemModalOpen, setIsAddItemModalOpen] = useState(false);
  const [isReceiveModalOpen, setIsReceiveModalOpen] = useState(false);
  const [isInvoiceModalOpen, setIsInvoiceModalOpen] = useState(false);

  const { data: po, isLoading } = useQuery({
    queryKey: procurementKeys.purchaseOrderDetail(poId!),
    queryFn: () => purchaseOrderApi.getPurchaseOrder(poId!),
    enabled: !!poId,
  });

  const { data: invoices = [] } = useQuery({
    queryKey: ["vendor-invoices", projectId, poId],
    queryFn: () => threeWayMatchApi.getPOInvoices(projectId!, poId!),
    enabled: !!projectId && !!poId,
  });

  const createInvoiceMutation = useMutation({
    mutationFn: threeWayMatchApi.createInvoice,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["vendor-invoices", projectId, poId],
      });
      setIsInvoiceModalOpen(false);
      toast.success("Vendor invoice submitted successfully");
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, "Failed to submit vendor invoice"));
    },
  });

  const performMatchMutation = useMutation({
    mutationFn: threeWayMatchApi.performMatch,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["vendor-invoices", projectId, poId],
      });
      queryClient.invalidateQueries({
        queryKey: ["receiving-discrepancies", projectId, poId],
      });
      toast.success("3-Way Match Audit completed");
    },
    onError: (error: unknown) => {
      toast.error(
        getErrorMessage(error, "Failed to perform 3-way match audit"),
      );
    },
  });

  const resolveDiscrepancyMutation = useMutation({
    mutationFn: threeWayMatchApi.resolveDiscrepancy,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["receiving-discrepancies", projectId, poId],
      });
      queryClient.invalidateQueries({
        queryKey: ["vendor-invoices", projectId, poId],
      });
      toast.success("Discrepancy status updated");
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, "Failed to update discrepancy"));
    },
  });

  const addItemMutation = useMutation({
    mutationFn: purchaseOrderApi.addItem,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: procurementKeys.purchaseOrderDetail(poId!),
      });
      setIsAddItemModalOpen(false);
      toast.success("Item added successfully");
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, "Failed to add item"));
    },
  });

  const statusMutation = useMutation({
    mutationFn: purchaseOrderApi.changeStatus,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: procurementKeys.purchaseOrderDetail(poId!),
      });
      toast.success("Status updated");
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, "Failed to update status"));
    },
  });

  const receiveMutation = useMutation({
    mutationFn: purchaseOrderApi.receiveItems,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: procurementKeys.purchaseOrderDetail(poId!),
      });
      setIsReceiveModalOpen(false);
      toast.success("Items received");
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, "Failed to receive items"));
    },
  });

  if (isLoading || !po) {
    return (
      <div className="flex h-[50vh] items-center justify-center">
        <LoadingSpinner />
      </div>
    );
  }

  const handleAddItem = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const data = {
      description: formData.get("description") as string,
      category: formData.get("category") as string,
      quantity: Number(formData.get("quantity")),
      unit: formData.get("unit") as string,
      unitCost: Number(formData.get("unitCost")),
      sortOrder: po.items?.length || 0,
    };
    addItemMutation.mutate({ id: poId!, data });
  };

  const handleReceive = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const itemsToReceive: {
      itemId: string;
      quantityReceived: number;
      notes?: string;
    }[] = [];

    po.items?.forEach((item: { id: string }) => {
      const qtyStr = formData.get(`qty_${item.id}`);
      if (qtyStr) {
        const qty = Number(qtyStr);
        if (qty > 0) {
          itemsToReceive.push({
            itemId: item.id,
            quantityReceived: qty,
            notes: (formData.get(`notes_${item.id}`) as string) || undefined,
          });
        }
      }
    });

    if (itemsToReceive.length === 0) {
      toast.error("Please enter received quantities");
      return;
    }

    receiveMutation.mutate({ id: poId!, items: itemsToReceive });
  };

  const canEditItems = ["draft", "submitted", "approved"].includes(po.status);
  const canReceive = ["sent", "partially_received"].includes(po.status);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Link
            to={`/projects/${projectId}/purchase-orders`}
            className="flex items-center text-sm font-medium text-[#718096] hover:text-[#E1E1E1]"
          >
            <ArrowLeft className="mr-1 h-4 w-4" />
            Back to List
          </Link>
        </div>
        <div className="flex items-center gap-3">
          {po.status === "draft" && (
            <Button
              onClick={() =>
                statusMutation.mutate({ id: poId!, status: "submitted" })
              }
            >
              Submit for Approval
            </Button>
          )}
          {po.status === "submitted" && (
            <Button
              onClick={() =>
                statusMutation.mutate({ id: poId!, status: "approved" })
              }
              className="bg-green-600 hover:bg-green-700"
            >
              <Check className="mr-2 h-4 w-4" /> Approve PO
            </Button>
          )}
          {po.status === "approved" && (
            <Button
              onClick={() =>
                statusMutation.mutate({ id: poId!, status: "sent" })
              }
              className="bg-[#A68B5B] hover:bg-[#A68B5B]/90"
            >
              <Send className="mr-2 h-4 w-4" /> Mark as Sent
            </Button>
          )}
          {canReceive && (
            <>
              <Button
                onClick={() => setIsReceiveModalOpen(true)}
                className="bg-amber-600 hover:bg-amber-700"
              >
                <Box className="mr-2 h-4 w-4" /> Receive Items
              </Button>
              <Button
                onClick={() => setIsInvoiceModalOpen(true)}
                className="bg-indigo-600 hover:bg-indigo-700 text-white"
              >
                <Clock className="mr-2 h-4 w-4" /> Log Vendor Invoice
              </Button>
            </>
          )}
          <Button variant="outline" onClick={() => window.print()}>
            <Printer className="mr-2 h-4 w-4" /> Print
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardContent className="p-6">
              <div className="flex justify-between items-start mb-6">
                <div>
                  <h1 className="text-2xl font-bold text-white">{po.title}</h1>
                  <p className="text-[#718096] mt-1">
                    PO Number: {po.poNumber}
                  </p>
                </div>
                <StatusBadge
                  label={po.status}
                  variant={
                    po.status === "draft"
                      ? "neutral"
                      : po.status === "approved"
                        ? "success"
                        : po.status === "sent"
                          ? "success"
                          : "neutral"
                  }
                />
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-6 py-4 border-y">
                <div>
                  <p className="text-sm text-[#718096]">Order Date</p>
                  <p className="font-medium">
                    {po.orderDate
                      ? format(new Date(po.orderDate), "MMM d, yyyy")
                      : "—"}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-[#718096]">Required By</p>
                  <p className="font-medium">
                    {po.requiredByDate
                      ? format(new Date(po.requiredByDate), "MMM d, yyyy")
                      : "—"}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-[#718096]">Total Amount</p>
                  <p className="font-medium text-[#A68B5B]">
                    {formatCurrency(Number(po.totalAmount))}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-[#718096]">Vendor</p>
                  <p className="font-medium">
                    {po.vendor?.companyName || po.vendorName || "—"}
                  </p>
                </div>
              </div>

              {po.description && (
                <div className="mt-6">
                  <h3 className="text-sm font-medium text-white mb-2">
                    Description / Notes
                  </h3>
                  <p className="text-[#718096] bg-[#0A0A0A] p-4 rounded-lg whitespace-pre-wrap">
                    {po.description}
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-0">
              <div className="flex items-center justify-between p-6 border-b">
                <h3 className="font-semibold text-lg">Line Items</h3>
                {canEditItems && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setIsAddItemModalOpen(true)}
                  >
                    <Plus className="mr-2 h-4 w-4" /> Add Item
                  </Button>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#0A0A0A] border-b">
                    <tr>
                      <th className="px-6 py-3 font-medium text-[#E1E1E1]">
                        Description
                      </th>
                      <th className="px-6 py-3 font-medium text-[#E1E1E1] text-right">
                        Qty
                      </th>
                      <th className="px-6 py-3 font-medium text-[#E1E1E1] text-right">
                        Unit Price
                      </th>
                      <th className="px-6 py-3 font-medium text-[#E1E1E1] text-right">
                        Total
                      </th>
                      <th className="px-6 py-3 font-medium text-[#E1E1E1] text-center">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {po.items?.map(
                      (item: {
                        id: string;
                        description: string;
                        category: string;
                        unit: string;
                        quantity: number | string;
                        unitCost: number | string;
                        totalCost: number | string;
                        quantityReceived: number | string;
                      }) => (
                        <tr key={item.id} className="hover:bg-[#0A0A0A]">
                          <td className="px-6 py-4">
                            <p className="font-medium text-white">
                              {item.description}
                            </p>
                            <p className="text-xs text-[#718096]">
                              {item.category}
                            </p>
                          </td>
                          <td className="px-6 py-4 text-right">
                            {item.quantity} {item.unit}
                          </td>
                          <td className="px-6 py-4 text-right">
                            {formatCurrency(Number(item.unitCost))}
                          </td>
                          <td className="px-6 py-4 text-right font-medium">
                            {formatCurrency(Number(item.totalCost))}
                          </td>
                          <td className="px-6 py-4 text-center">
                            {Number(item.quantityReceived) === 0 ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-[#1A1A1A] text-gray-800">
                                Pending
                              </span>
                            ) : Number(item.quantityReceived) <
                              Number(item.quantity) ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-amber-100 text-amber-800">
                                {Number(item.quantityReceived)} Rcvd
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-green-950/20 text-green-800">
                                Received
                              </span>
                            )}
                          </td>
                        </tr>
                      ),
                    )}
                    {(!po.items || po.items.length === 0) && (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-6 py-8 text-center text-[#718096]"
                        >
                          No line items added yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot className="bg-[#0A0A0A]">
                    <tr>
                      <td
                        colSpan={3}
                        className="px-6 py-3 text-right font-medium text-[#E1E1E1]"
                      >
                        Subtotal
                      </td>
                      <td className="px-6 py-3 text-right font-medium text-white">
                        {formatCurrency(Number(po.subtotal))}
                      </td>
                      <td></td>
                    </tr>
                    <tr>
                      <td
                        colSpan={3}
                        className="px-6 py-3 text-right font-medium text-[#E1E1E1]"
                      >
                        Tax
                      </td>
                      <td className="px-6 py-3 text-right font-medium text-white">
                        {formatCurrency(Number(po.taxAmount))}
                      </td>
                      <td></td>
                    </tr>
                    <tr>
                      <td
                        colSpan={3}
                        className="px-6 py-3 text-right font-bold text-white text-lg"
                      >
                        Total
                      </td>
                      <td className="px-6 py-3 text-right font-bold text-[#A68B5B] text-lg">
                        {formatCurrency(Number(po.totalAmount))}
                      </td>
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardContent className="p-6">
              <h3 className="font-semibold text-lg mb-4">Status History</h3>
              <div className="space-y-4">
                {po.statusHistory?.map(
                  (history: {
                    id: string;
                    toStatus: string;
                    createdAt: string | Date;
                    notes?: string | null;
                  }) => (
                    <div
                      key={history.id}
                      className="relative pl-6 pb-4 border-l-2 border-[#1A1A1A] last:border-0 last:pb-0"
                    >
                      <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-blue-100 border-2 border-white flex items-center justify-center">
                        <div className="w-2 h-2 rounded-full bg-blue-950/400" />
                      </div>
                      <p className="text-sm font-medium text-white">
                        Changed to{" "}
                        <span className="capitalize">
                          {history.toStatus.replace("_", " ")}
                        </span>
                      </p>
                      <div className="flex items-center gap-2 mt-1 text-xs text-[#718096]">
                        <Clock className="w-3 h-3" />
                        {format(
                          new Date(history.createdAt),
                          "MMM d, yyyy h:mm a",
                        )}
                      </div>
                      {history.notes && (
                        <p className="text-sm text-[#718096] mt-2 bg-[#0A0A0A] p-2 rounded">
                          {history.notes}
                        </p>
                      )}
                    </div>
                  ),
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <Modal
        isOpen={isAddItemModalOpen}
        onClose={() => setIsAddItemModalOpen(false)}
        title="Add Line Item"
      >
        <form onSubmit={handleAddItem} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
              Description *
            </label>
            <Input
              name="description"
              required
              placeholder="e.g. 2x4x8 SPF Lumber"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                Category
              </label>
              <select
                name="category"
                className="w-full h-10 px-3 rounded-md border border-[#1A1A1A] bg-[#111111]"
              >
                <option value="materials">Materials</option>
                <option value="equipment">Equipment</option>
                <option value="supplies">Supplies</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                Unit
              </label>
              <Input name="unit" required placeholder="ea, lf, sf, etc." />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                Quantity
              </label>
              <Input type="number" step="0.01" name="quantity" required />
            </div>
            <div>
              <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                Unit Cost ($)
              </label>
              <Input type="number" step="0.01" name="unitCost" required />
            </div>
          </div>
          <div className="pt-4 flex justify-end gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsAddItemModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={addItemMutation.isPending}>
              {addItemMutation.isPending ? "Adding..." : "Add Item"}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={isReceiveModalOpen}
        onClose={() => setIsReceiveModalOpen(false)}
        title="Receive Materials"
      >
        <form onSubmit={handleReceive} className="space-y-4">
          <p className="text-sm text-[#718096] mb-4">
            Enter the quantities received for each line item. You can receive
            partial quantities.
          </p>
          <div className="space-y-4 max-h-[50vh] overflow-y-auto">
            {po.items
              ?.filter(
                (item: {
                  id: string;
                  description: string;
                  unit: string;
                  quantity: number | string;
                  quantityReceived: number | string;
                }) => Number(item.quantityReceived) < Number(item.quantity),
              )
              .map(
                (item: {
                  id: string;
                  description: string;
                  unit: string;
                  quantity: number | string;
                  quantityReceived: number | string;
                }) => (
                  <div
                    key={item.id}
                    className="border p-4 rounded-lg bg-[#0A0A0A]"
                  >
                    <div className="flex justify-between mb-2">
                      <span className="font-medium text-sm">
                        {item.description}
                      </span>
                      <span className="text-sm text-[#718096]">
                        {Number(item.quantityReceived)} /{" "}
                        {Number(item.quantity)} {item.unit} Rcvd
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-[#718096] mb-1">
                          Qty Receiving Now
                        </label>
                        <Input
                          type="number"
                          step="0.01"
                          name={`qty_${item.id}`}
                          defaultValue={
                            Number(item.quantity) -
                            Number(item.quantityReceived)
                          }
                          max={
                            Number(item.quantity) -
                            Number(item.quantityReceived)
                          }
                          min="0"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#718096] mb-1">
                          Notes (Optional)
                        </label>
                        <Input
                          name={`notes_${item.id}`}
                          placeholder="Condition, location..."
                        />
                      </div>
                    </div>
                  </div>
                ),
              )}
          </div>
          <div className="pt-4 flex justify-end gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsReceiveModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={receiveMutation.isPending}
              className="bg-amber-600 hover:bg-amber-700"
            >
              {receiveMutation.isPending ? "Saving..." : "Confirm Received"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Log Vendor Invoice Modal */}
      <Modal
        isOpen={isInvoiceModalOpen}
        onClose={() => setIsInvoiceModalOpen(false)}
        title="Log Vendor Invoice & Run 3-Way Match"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const formData = new FormData(e.currentTarget);
            const invoiceNumber = formData.get("invoiceNumber") as string;
            const invoiceDate = formData.get("invoiceDate") as string;
            const taxAmount = Number(formData.get("taxAmount") || 0);

            const lineItems = (po.items || []).map(
              (item: PurchaseOrderItem) => ({
                poItemId: item.id,
                description: item.description,
                quantityInvoiced: Number(
                  formData.get(`inv_qty_${item.id}`) || item.quantity,
                ),
                unitCostInvoiced: Number(
                  formData.get(`inv_cost_${item.id}`) || item.unitCost,
                ),
              }),
            );

            createInvoiceMutation.mutate({
              projectId: projectId!,
              purchaseOrderId: poId!,
              vendorId: po.vendorId || undefined,
              invoiceNumber,
              invoiceDate,
              taxAmount,
              lineItems,
            });
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#718096] mb-1">
                Invoice Number *
              </label>
              <Input name="invoiceNumber" placeholder="INV-9901" required />
            </div>
            <div>
              <label className="block text-xs text-[#718096] mb-1">
                Invoice Date *
              </label>
              <Input
                type="date"
                name="invoiceDate"
                defaultValue={new Date().toISOString().split("T")[0]}
                required
              />
            </div>
          </div>
          <div>
            <label className="block text-xs text-[#718096] mb-1">
              Tax Amount ($)
            </label>
            <Input
              type="number"
              step="0.01"
              name="taxAmount"
              defaultValue="0"
            />
          </div>

          <div className="border-t pt-3">
            <p className="text-xs font-semibold text-white mb-2">
              Invoiced Line Items
            </p>
            <div className="space-y-3 max-h-[40vh] overflow-y-auto">
              {po.items?.map((item: PurchaseOrderItem) => (
                <div
                  key={item.id}
                  className="p-3 border rounded bg-[#0A0A0A] space-y-2"
                >
                  <p className="text-xs font-medium text-white">
                    {item.description}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] text-[#718096]">
                        Qty Invoiced
                      </label>
                      <Input
                        type="number"
                        step="0.01"
                        name={`inv_qty_${item.id}`}
                        defaultValue={item.quantity}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-[#718096]">
                        Unit Price ($)
                      </label>
                      <Input
                        type="number"
                        step="0.01"
                        name={`inv_cost_${item.id}`}
                        defaultValue={item.unitCost}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-4 flex justify-end gap-3 border-t">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsInvoiceModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={createInvoiceMutation.isPending}
              className="bg-indigo-600 hover:bg-indigo-700 text-white"
            >
              {createInvoiceMutation.isPending
                ? "Submitting..."
                : "Submit Invoice"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* 3-Way Match & Vendor Invoices Section */}
      {invoices.length > 0 && (
        <Card className="p-6 space-y-4">
          <h2 className="text-lg font-semibold text-white">
            3-Way Match Invoices & Discrepancies
          </h2>
          <div className="space-y-4">
            {invoices.map((inv: VendorInvoice) => (
              <div
                key={inv.id}
                className="p-4 border rounded-lg bg-[#111111] space-y-3"
              >
                <div className="flex justify-between items-center">
                  <div>
                    <span className="font-semibold text-white">
                      Invoice #{inv.invoiceNumber}
                    </span>
                    <span className="ml-3 text-xs text-[#718096]">
                      Total: ${inv.totalAmount}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge
                      label={inv.matchStatus}
                      variant={
                        inv.matchStatus === "MATCHED"
                          ? "success"
                          : inv.matchStatus === "DISCREPANCY_FLAGGED"
                            ? "danger"
                            : "warning"
                      }
                    />
                    <Button
                      size="sm"
                      onClick={() => performMatchMutation.mutate(inv.id)}
                      disabled={
                        performMatchMutation.isPending ||
                        inv.matchStatus === "MATCHED" ||
                        inv.matchStatus === "APPROVED_WITH_VARIANCE"
                      }
                      className="text-xs bg-[#A68B5B] hover:bg-[#8A7048] disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {inv.matchStatus === "MATCHED"
                        ? "Matched"
                        : inv.matchStatus === "APPROVED_WITH_VARIANCE"
                          ? "Approved"
                          : "Run 3-Way Match"}
                    </Button>
                  </div>
                </div>

                {inv.discrepancies && inv.discrepancies.length > 0 && (
                  <div className="p-3 bg-red-950/30 border border-red-800/40 rounded space-y-2">
                    <p className="text-xs font-semibold text-red-400">
                      Flagged Discrepancies:
                    </p>
                    {inv.discrepancies.map((d: ReceivingDiscrepancy) => (
                      <div
                        key={d.id}
                        className="flex justify-between items-center text-xs text-red-200"
                      >
                        <span>
                          [{d.discrepancyType}] Expected: {d.expectedValue},
                          Actual: {d.actualValue} (Variance: ${d.varianceAmount}
                          ) - Status: {d.status}
                        </span>
                        {d.status === "OPEN" && (
                          <Button
                            size="sm"
                            onClick={() =>
                              resolveDiscrepancyMutation.mutate({
                                id: d.id,
                                status: "RESOLVED",
                                notes: "Resolved by PM",
                              })
                            }
                            className="bg-green-700 text-[10px] py-1 px-2"
                          >
                            Resolve
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
