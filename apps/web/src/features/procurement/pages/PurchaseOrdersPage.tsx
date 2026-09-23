import React, { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Search, XCircle } from "lucide-react";
import { purchaseOrderApi, vendorApi } from "@/lib/api/procurement.api";
import { procurementKeys } from "@/lib/query-keys";
import { PageHeader, StatusBadge, LoadingSpinner } from "@/components/ui";
import { format } from "date-fns";
import { toast } from "sonner";
import { getErrorMessage } from "@/lib/utils";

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="bg-[#111111] rounded border border-[#1A1A1A] shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex justify-between items-center p-4 border-b border-[#1A1A1A]">
          <h2 className="text-lg font-semibold text-white">{title}</h2>
          <button
            onClick={onClose}
            className="text-[#718096] hover:text-white transition-colors"
          >
            <XCircle className="w-5 h-5" />
          </button>
        </div>
        <div className="p-4 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
};

export function PurchaseOrdersPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  const { data: pos = [], isLoading } = useQuery({
    queryKey: procurementKeys.purchaseOrders(projectId!, statusFilter),
    queryFn: () =>
      purchaseOrderApi.getPurchaseOrders(projectId!, statusFilter || undefined),
    enabled: !!projectId,
  });

  const { data: vendors = [] } = useQuery({
    queryKey: procurementKeys.vendors(),
    queryFn: () => vendorApi.getVendors(),
  });

  const createMutation = useMutation({
    mutationFn: purchaseOrderApi.createPurchaseOrder,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: procurementKeys.purchaseOrders(projectId!),
      });
      setIsCreateModalOpen(false);
      toast.success("Purchase Order created successfully");
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, "Failed to create PO"));
    },
  });

  const filteredPOs = pos.filter(
    (po) =>
      po.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      po.poNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
      po.vendorName?.toLowerCase().includes(searchTerm.toLowerCase()),
  );

  const handleCreate = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const vendorId = formData.get("vendorId") as string;
    const selectedVendor = vendors.find((v) => v.id === vendorId);

    createMutation.mutate({
      projectId: projectId!,
      title: formData.get("title") as string,
      description: (formData.get("description") as string) || undefined,
      vendorId: vendorId || undefined,
      vendorName: selectedVendor?.companyName || undefined,
      requiredByDate: formData.get("requiredByDate")
        ? new Date(formData.get("requiredByDate") as string)
        : undefined,
      taxRate: 0,
      shippingCost: 0,
      currency: "USD",
    });
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
    }).format(amount);
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "draft":
        return "neutral";
      case "submitted":
        return "warning";
      case "approved":
        return "success";
      case "sent":
        return "success";
      case "partially_received":
        return "warning";
      case "received":
        return "success";
      case "closed":
        return "neutral";
      case "void":
        return "danger";
      default:
        return "neutral";
    }
  };

  if (isLoading) {
    return (
      <div className="flex h-[50vh] items-center justify-center">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Purchase Orders"
        description="Manage project procurement and material orders."
        actions={
          <Button onClick={() => setIsCreateModalOpen(true)} className="gap-2">
            <Plus className="h-4 w-4" />
            Create PO
          </Button>
        }
      />

      <div className="flex items-center gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#4A5568]" />
          <Input
            placeholder="Search POs by title, number, or vendor..."
            value={searchTerm}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
              setSearchTerm(e.target.value)
            }
            className="pl-9"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-10 rounded-md border border-[#1A1A1A] bg-[#0A0A0A] text-white px-3 outline-none focus:border-[#A68B5B] transition-all"
        >
          <option value="">All Statuses</option>
          <option value="draft">Draft</option>
          <option value="approved">Approved</option>
          <option value="sent">Sent to Vendor</option>
          <option value="partially_received">Partially Received</option>
          <option value="received">Received</option>
        </select>
      </div>

      <div className="bg-[#111111] rounded border border-[#1A1A1A] overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="bg-[#0A0A0A] border-b border-[#1A1A1A]">
            <tr>
              <th className="px-4 py-3 font-medium text-[#E1E1E1]">
                PO Number
              </th>
              <th className="px-4 py-3 font-medium text-[#E1E1E1]">Title</th>
              <th className="px-4 py-3 font-medium text-[#E1E1E1]">Vendor</th>
              <th className="px-4 py-3 font-medium text-[#E1E1E1]">Status</th>
              <th className="px-4 py-3 font-medium text-[#E1E1E1] text-right">
                Amount
              </th>
              <th className="px-4 py-3 font-medium text-[#E1E1E1]">
                Req. Date
              </th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1A1A1A]">
            {filteredPOs.map((po) => (
              <tr
                key={po.id}
                className="hover:bg-[#111111]/[0.02] transition-colors"
              >
                <td className="px-4 py-3 font-medium text-white">
                  {po.poNumber}
                </td>
                <td className="px-4 py-3 text-[#E1E1E1]">{po.title}</td>
                <td className="px-4 py-3 text-[#718096]">
                  {po.vendorName || "—"}
                </td>
                <td className="px-4 py-3">
                  <StatusBadge
                    label={po.status}
                    variant={getStatusColor(po.status)}
                  />
                </td>
                <td className="px-4 py-3 text-right font-medium text-white">
                  {formatCurrency(Number(po.totalAmount))}
                </td>
                <td className="px-4 py-3 text-[#718096]">
                  {po.requiredByDate
                    ? format(new Date(po.requiredByDate), "MMM d, yyyy")
                    : "—"}
                </td>
                <td className="px-4 py-3 text-right">
                  <Link to={`/projects/${projectId}/purchase-orders/${po.id}`}>
                    <Button variant="outline" size="sm" className="gap-2">
                      View
                    </Button>
                  </Link>
                </td>
              </tr>
            ))}
            {filteredPOs.length === 0 && (
              <tr>
                <td
                  colSpan={7}
                  className="px-4 py-8 text-center text-[#718096]"
                >
                  No purchase orders found matching your search.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Modal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        title="Create Purchase Order"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
              Title *
            </label>
            <Input
              name="title"
              required
              placeholder="e.g. Framing Lumber Order"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
              Vendor
            </label>
            <select
              name="vendorId"
              className="w-full h-10 px-3 rounded-md border border-[#1A1A1A] bg-[#0A0A0A] text-white outline-none focus:border-[#A68B5B] transition-all"
            >
              <option value="">Select a vendor...</option>
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.companyName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
              Required By Date
            </label>
            <Input type="date" name="requiredByDate" />
          </div>
          <div>
            <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
              Description
            </label>
            <textarea
              name="description"
              rows={3}
              className="w-full rounded-md border border-[#1A1A1A] bg-[#0A0A0A] text-white p-3 text-sm focus:border-[#A68B5B] focus:outline-none transition-all"
              placeholder="Additional details..."
            />
          </div>
          <div className="pt-4 flex justify-end gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsCreateModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? "Creating..." : "Create PO"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
