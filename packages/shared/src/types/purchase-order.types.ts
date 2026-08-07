import { z } from "zod";

// Vendor Schemas
export const vendorSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string().uuid(),
  companyName: z.string().min(1, "Company name is required"),
  contactName: z.string().nullable().optional(),
  email: z.string().email().nullable().optional(),
  phone: z.string().nullable().optional(),
  address: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  taxId: z.string().nullable().optional(),
  paymentTerms: z.string().default("net_30"),
  reliabilityScore: z.coerce.number().min(0).max(5).nullable().optional(),
  notes: z.string().nullable().optional(),
  isActive: z.boolean().default(true),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
});

export const createVendorSchema = vendorSchema.omit({
  id: true,
  tenantId: true,
  createdAt: true,
  updatedAt: true,
  reliabilityScore: true,
});

export const updateVendorSchema = createVendorSchema.partial();

export type Vendor = z.infer<typeof vendorSchema>;
export type CreateVendorInput = z.infer<typeof createVendorSchema>;
export type UpdateVendorInput = z.infer<typeof updateVendorSchema>;

// Purchase Order Item Schemas
export const purchaseOrderItemSchema = z.object({
  id: z.string().uuid(),
  purchaseOrderId: z.string().uuid(),
  description: z.string().min(1, "Description is required"),
  category: z.string().min(1, "Category is required"),
  quantity: z.coerce.number().min(0.01),
  unit: z.string().min(1, "Unit is required"),
  unitCost: z.coerce.number().min(0),
  totalCost: z.coerce.number(),
  quantityReceived: z.coerce.number().min(0).default(0),
  receivedAt: z.coerce.date().nullable().optional(),
  notes: z.string().nullable().optional(),
  sortOrder: z.number().int().default(0),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
});

export const createPurchaseOrderItemSchema = purchaseOrderItemSchema.omit({
  id: true,
  purchaseOrderId: true,
  totalCost: true,
  quantityReceived: true,
  receivedAt: true,
  createdAt: true,
  updatedAt: true,
});

export const updatePurchaseOrderItemSchema =
  createPurchaseOrderItemSchema.partial();

export type PurchaseOrderItem = z.infer<typeof purchaseOrderItemSchema>;
export type CreatePurchaseOrderItemInput = z.infer<
  typeof createPurchaseOrderItemSchema
>;
export type UpdatePurchaseOrderItemInput = z.infer<
  typeof updatePurchaseOrderItemSchema
>;

// Purchase Order Status History Schemas
export const purchaseOrderStatusHistorySchema = z.object({
  id: z.string().uuid(),
  purchaseOrderId: z.string().uuid(),
  fromStatus: z.string(),
  toStatus: z.string(),
  changedBy: z.string().uuid(),
  notes: z.string().nullable().optional(),
  createdAt: z.coerce.date(),
});

export type PurchaseOrderStatusHistory = z.infer<
  typeof purchaseOrderStatusHistorySchema
>;

// Purchase Order Schemas
export const purchaseOrderSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string().uuid(),
  projectId: z.string().uuid(),
  poNumber: z.string(),
  title: z.string().min(1, "Title is required"),
  description: z.string().nullable().optional(),
  status: z.string().default("draft"),
  vendorId: z.string().uuid().nullable().optional(),
  vendorName: z.string().nullable().optional(),
  subtotal: z.coerce.number(),
  taxRate: z.coerce.number().min(0).max(1).default(0),
  taxAmount: z.coerce.number(),
  shippingCost: z.coerce.number().default(0),
  totalAmount: z.coerce.number(),
  currency: z.string().default("USD"),
  orderDate: z.coerce.date().nullable().optional(),
  requiredByDate: z.coerce.date().nullable().optional(),
  expectedDelivery: z.coerce.date().nullable().optional(),
  actualDelivery: z.coerce.date().nullable().optional(),
  shipToAddress: z.string().nullable().optional(),
  shippingMethod: z.string().nullable().optional(),
  trackingNumber: z.string().nullable().optional(),
  requestedBy: z.string().uuid(),
  approvedById: z.string().uuid().nullable().optional(),
  approvedAt: z.coerce.date().nullable().optional(),
  budgetItemId: z.string().uuid().nullable().optional(),
  changeOrderId: z.string().uuid().nullable().optional(),
  notes: z.string().nullable().optional(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
});

export const createPurchaseOrderSchema = purchaseOrderSchema
  .omit({
    id: true,
    tenantId: true,
    poNumber: true,
    status: true,
    subtotal: true,
    taxAmount: true,
    totalAmount: true,
    requestedBy: true,
    approvedById: true,
    approvedAt: true,
    createdAt: true,
    updatedAt: true,
    orderDate: true,
    actualDelivery: true,
  })
  .extend({
    items: z.array(createPurchaseOrderItemSchema).optional(),
  });

export const updatePurchaseOrderSchema = createPurchaseOrderSchema
  .omit({ items: true })
  .partial();

export const receivePurchaseOrderItemSchema = z.object({
  quantityReceived: z.coerce.number().min(0),
  notes: z.string().nullable().optional(),
});

export type PurchaseOrder = z.infer<typeof purchaseOrderSchema> & {
  items?: PurchaseOrderItem[];
  statusHistory?: PurchaseOrderStatusHistory[];
  vendor?: Vendor;
};
export type CreatePurchaseOrderInput = z.infer<
  typeof createPurchaseOrderSchema
>;
export type UpdatePurchaseOrderInput = z.infer<
  typeof updatePurchaseOrderSchema
>;
export type ReceivePurchaseOrderItemInput = z.infer<
  typeof receivePurchaseOrderItemSchema
>;

// 3-Way Match & Vendor Invoicing Types
export interface VendorInvoiceLineItem {
  id: string;
  tenantId: string;
  vendorInvoiceId: string;
  poItemId?: string | null;
  description: string;
  quantityInvoiced: number;
  unitCostInvoiced: number;
  totalInvoiced: number;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface ReceivingDiscrepancy {
  id: string;
  tenantId: string;
  projectId: string;
  purchaseOrderId: string;
  vendorInvoiceId?: string | null;
  discrepancyType:
    | "QUANTITY_MISMATCH"
    | "PRICE_VARIANCE"
    | "UNAPPROVED_ITEM"
    | "DELIVERY_DELAY";
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  status: "OPEN" | "UNDER_REVIEW" | "RESOLVED" | "WAIVED";
  expectedValue: number;
  actualValue: number;
  varianceAmount: number;
  resolutionNotes?: string | null;
  resolvedBy?: string | null;
  resolvedAt?: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface VendorInvoice {
  id: string;
  tenantId: string;
  projectId: string;
  vendorId?: string | null;
  purchaseOrderId: string;
  invoiceNumber: string;
  invoiceDate: Date | string;
  dueDate?: Date | string | null;
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  matchStatus:
    | "PENDING"
    | "MATCHED"
    | "DISCREPANCY_FLAGGED"
    | "APPROVED_WITH_VARIANCE"
    | "REJECTED";
  discrepancyReason?: string | null;
  lineItems?: VendorInvoiceLineItem[];
  discrepancies?: ReceivingDiscrepancy[];
  purchaseOrder?: { id: string; poNumber: string; title: string };
  vendor?: { id: string; companyName: string };
  createdAt: Date | string;
  updatedAt: Date | string;
}
