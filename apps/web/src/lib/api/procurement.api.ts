import { api } from "@/lib/api/core";
import type {
  PurchaseOrder,
  CreatePurchaseOrderInput,
  UpdatePurchaseOrderInput,
  CreatePurchaseOrderItemInput,
  UpdatePurchaseOrderItemInput,
  Vendor,
  CreateVendorInput,
  UpdateVendorInput,
  VendorInvoice,
  ReceivingDiscrepancy,
} from "@pillar/shared";

// ============================================================================
// VENDORS
// ============================================================================

export const vendorApi = {
  getVendors: async () => {
    const res = await api.get<{ data: Vendor[] }>("/vendors");
    return res.data.data;
  },

  getVendor: async (id: string) => {
    const res = await api.get<{ data: Vendor }>(`/vendors/${id}`);
    return res.data.data;
  },

  createVendor: async (data: CreateVendorInput) => {
    const res = await api.post<{ data: Vendor }>("/vendors", data);
    return res.data.data;
  },

  updateVendor: async ({
    id,
    data,
  }: {
    id: string;
    data: UpdateVendorInput;
  }) => {
    const res = await api.patch<{ data: Vendor }>(`/vendors/${id}`, data);
    return res.data.data;
  },

  deleteVendor: async (id: string) => {
    await api.delete(`/vendors/${id}`);
  },
};

// ============================================================================
// PURCHASE ORDERS
// ============================================================================

export const purchaseOrderApi = {
  getPurchaseOrders: async (projectId: string, status?: string) => {
    const res = await api.get<{ data: PurchaseOrder[] }>(
      `/purchase-orders/projects/${projectId}`,
      {
        params: { status },
      },
    );
    return res.data.data;
  },

  getPurchaseOrder: async (id: string) => {
    const res = await api.get<{ data: PurchaseOrder }>(
      `/purchase-orders/${id}`,
    );
    return res.data.data;
  },

  createPurchaseOrder: async (data: CreatePurchaseOrderInput) => {
    const res = await api.post<{ data: PurchaseOrder }>(
      "/purchase-orders",
      data,
    );
    return res.data.data;
  },

  updatePurchaseOrder: async ({
    id,
    data,
  }: {
    id: string;
    data: UpdatePurchaseOrderInput;
  }) => {
    const res = await api.patch<{ data: PurchaseOrder }>(
      `/purchase-orders/${id}`,
      data,
    );
    return res.data.data;
  },

  deletePurchaseOrder: async (id: string) => {
    await api.delete(`/purchase-orders/${id}`);
  },

  changeStatus: async ({
    id,
    status,
    notes,
  }: {
    id: string;
    status: string;
    notes?: string;
  }) => {
    const res = await api.post<{ data: PurchaseOrder }>(
      `/purchase-orders/${id}/status`,
      { status, notes },
    );
    return res.data.data;
  },

  // Items
  addItem: async ({
    id,
    data,
  }: {
    id: string;
    data: Omit<CreatePurchaseOrderItemInput, "purchaseOrderId">;
  }) => {
    const res = await api.post<{ data: unknown }>(
      `/purchase-orders/${id}/items`,
      data,
    );
    return res.data.data;
  },

  updateItem: async ({
    id,
    itemId,
    data,
  }: {
    id: string;
    itemId: string;
    data: UpdatePurchaseOrderItemInput;
  }) => {
    const res = await api.patch<{ data: unknown }>(
      `/purchase-orders/${id}/items/${itemId}`,
      data,
    );
    return res.data.data;
  },

  deleteItem: async ({ id, itemId }: { id: string; itemId: string }) => {
    await api.delete(`/purchase-orders/${id}/items/${itemId}`);
  },

  // Receiving
  receiveItems: async ({
    id,
    items,
  }: {
    id: string;
    items: { itemId: string; quantityReceived: number; notes?: string }[];
  }) => {
    const res = await api.post<{ data: PurchaseOrder }>(
      `/purchase-orders/${id}/receive`,
      { items },
    );
    return res.data.data;
  },
};

// THREE-WAY MATCHING & INVOICING

export const threeWayMatchApi = {
  createInvoice: async (data: {
    projectId: string;
    purchaseOrderId: string;
    vendorId?: string;
    invoiceNumber: string;
    invoiceDate: string;
    dueDate?: string;
    taxAmount?: number;
    lineItems: {
      poItemId?: string;
      description: string;
      quantityInvoiced: number;
      unitCostInvoiced: number;
    }[];
  }) => {
    const res = await api.post<{ data: VendorInvoice }>(
      `/purchase-orders/${data.purchaseOrderId}/invoices`,
      data,
    );
    return res.data.data;
  },

  createVendorInvoice: async (
    projectId: string,
    purchaseOrderId: string,
    data: {
      vendorId?: string;
      invoiceNumber: string;
      invoiceDate: string;
      dueDate?: string;
      taxAmount?: number;
      lineItems: {
        poItemId?: string;
        description: string;
        quantityInvoiced: number;
        unitCostInvoiced: number;
      }[];
    },
  ) => {
    const res = await api.post<{ data: VendorInvoice }>(
      `/purchase-orders/${purchaseOrderId}/invoices`,
      { ...data, projectId, purchaseOrderId },
    );
    return res.data.data;
  },

  getInvoices: async (projectId: string, purchaseOrderId?: string) => {
    const res = await api.get<{ data: VendorInvoice[] }>(
      `/purchase-orders/invoices/projects/${projectId}`,
      { params: purchaseOrderId ? { purchaseOrderId } : undefined },
    );
    return res.data.data;
  },

  getPOInvoices: async (_projectId: string, poId: string) => {
    const res = await api.get<{ data: VendorInvoice[] }>(
      `/purchase-orders/${poId}/invoices`,
    );
    return res.data.data;
  },

  getInvoice: async (id: string) => {
    const res = await api.get<{ data: VendorInvoice }>(
      `/purchase-orders/invoices/${id}`,
    );
    return res.data.data;
  },

  performMatch: async (id: string) => {
    const res = await api.post<{ data: VendorInvoice }>(
      `/purchase-orders/invoices/${id}/match`,
    );
    return res.data.data;
  },

  performThreeWayMatch: async (
    _projectId: string,
    poId: string,
    invoiceId: string,
  ) => {
    const res = await api.post<{ data: VendorInvoice }>(
      `/purchase-orders/${poId}/invoices/${invoiceId}/match`,
    );
    return res.data.data;
  },

  getDiscrepancies: async (projectId: string, status?: string) => {
    const res = await api.get<{ data: ReceivingDiscrepancy[] }>(
      `/purchase-orders/discrepancies/projects/${projectId}`,
      { params: { status } },
    );
    return res.data.data;
  },

  resolveDiscrepancy: async ({
    id,
    status,
    notes,
  }: {
    id: string;
    status: "RESOLVED" | "WAIVED";
    notes?: string;
  }) => {
    const res = await api.post<{ data: ReceivingDiscrepancy }>(
      `/purchase-orders/discrepancies/${id}/resolve`,
      { status, notes },
    );
    return res.data.data;
  },
};
