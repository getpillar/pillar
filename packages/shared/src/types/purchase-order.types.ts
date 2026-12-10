import { z } from "zod";

// Vendor Schemas
export const vendorSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string().uuid(),
  companyName: z.string().trim().min(1, "Company name is required").max(255),
  contactName: z.string().trim().max(255).nullable().optional(),
  email: z.string().trim().email().max(255).nullable().optional(),
  phone: z.string().trim().max(50).nullable().optional(),
  address: z.string().trim().max(2000).nullable().optional(),
  category: z.string().trim().max(100).nullable().optional(),
  taxId: z.string().trim().max(50).nullable().optional(),
  paymentTerms: z.string().trim().min(1).max(50).default("net_30"),
  reliabilityScore: z.coerce.number().min(0).max(5).nullable().optional(),
  notes: z.string().trim().max(5000).nullable().optional(),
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
  description: z.string().trim().min(1, "Description is required").max(2000),
  category: z.string().trim().min(1, "Category is required").max(100),
  quantity: z.coerce.number().min(0.01).max(99_999_999.99),
  unit: z.string().trim().min(1, "Unit is required").max(50),
  unitCost: z.coerce.number().min(0).max(999_999_999_999.99),
  totalCost: z.coerce.number().min(0),
  quantityReceived: z.coerce.number().min(0).max(99_999_999.99).default(0),
  receivedAt: z.coerce.date().nullable().optional(),
  notes: z.string().trim().max(5000).nullable().optional(),
  sortOrder: z.number().int().min(0).max(100_000).default(0),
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
export const PURCHASE_ORDER_STATUSES = [
  "draft",
  "submitted",
  "approved",
  "rejected",
  "sent",
  "partially_received",
  "received",
  "closed",
  "void",
] as const;

export type PurchaseOrderStatus = (typeof PURCHASE_ORDER_STATUSES)[number];
export const purchaseOrderStatusSchema = z.enum(PURCHASE_ORDER_STATUSES);

export const VENDOR_INVOICE_MATCH_STATUSES = [
  "PENDING",
  "MATCHED",
  "DISCREPANCY_FLAGGED",
  "APPROVED_WITH_VARIANCE",
  "REJECTED",
] as const;

export type VendorInvoiceMatchStatus =
  (typeof VENDOR_INVOICE_MATCH_STATUSES)[number];
export const vendorInvoiceMatchStatusSchema = z.enum(
  VENDOR_INVOICE_MATCH_STATUSES,
);

export const DISCREPANCY_TYPES = [
  "QUANTITY_MISMATCH",
  "PRICE_VARIANCE",
  "UNAPPROVED_ITEM",
  "DELIVERY_DELAY",
] as const;

export type DiscrepancyType = (typeof DISCREPANCY_TYPES)[number];
export const discrepancyTypeSchema = z.enum(DISCREPANCY_TYPES);

export const DISCREPANCY_SEVERITIES = [
  "LOW",
  "MEDIUM",
  "HIGH",
  "CRITICAL",
] as const;

export type DiscrepancySeverity = (typeof DISCREPANCY_SEVERITIES)[number];
export const discrepancySeveritySchema = z.enum(DISCREPANCY_SEVERITIES);

export const DISCREPANCY_STATUSES = [
  "OPEN",
  "UNDER_REVIEW",
  "RESOLVED",
  "WAIVED",
] as const;

export type DiscrepancyStatus = (typeof DISCREPANCY_STATUSES)[number];
export const discrepancyStatusSchema = z.enum(DISCREPANCY_STATUSES);

export const purchaseOrderSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string().uuid(),
  projectId: z.string().uuid(),
  poNumber: z.string(),
  title: z.string().trim().min(1, "Title is required").max(255),
  description: z.string().trim().max(5000).nullable().optional(),
  status: purchaseOrderStatusSchema.default("draft"),
  vendorId: z.string().uuid().nullable().optional(),
  vendorName: z.string().trim().max(255).nullable().optional(),
  subtotal: z.coerce.number().min(0),
  taxProfileId: z.string().uuid().nullable().optional(),
  taxRate: z.coerce.number().min(0).max(1).default(0),
  taxAmount: z.coerce.number().min(0),
  withholdingAmount: z.coerce.number().min(0).default(0),
  netPayable: z.coerce.number().min(0).default(0),
  shippingCost: z.coerce.number().min(0).max(99_999_999.99).default(0),
  totalAmount: z.coerce.number().min(0),
  currency: z.string().trim().min(3).max(3).default("USD"),
  orderDate: z.coerce.date().nullable().optional(),
  requiredByDate: z.coerce.date().nullable().optional(),
  expectedDelivery: z.coerce.date().nullable().optional(),
  actualDelivery: z.coerce.date().nullable().optional(),
  shipToAddress: z.string().trim().max(1000).nullable().optional(),
  shippingMethod: z.string().trim().max(100).nullable().optional(),
  trackingNumber: z.string().trim().max(255).nullable().optional(),
  requestedBy: z.string().uuid(),
  approvedById: z.string().uuid().nullable().optional(),
  approvedAt: z.coerce.date().nullable().optional(),
  budgetItemId: z.string().uuid().nullable().optional(),
  changeOrderId: z.string().uuid().nullable().optional(),
  notes: z.string().trim().max(5000).nullable().optional(),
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
    withholdingAmount: true,
    netPayable: true,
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
    items: z.array(createPurchaseOrderItemSchema).max(500).optional(),
  });

export const updatePurchaseOrderSchema = createPurchaseOrderSchema
  .omit({ projectId: true, items: true })
  .partial();

export const receivePurchaseOrderItemSchema = z.object({
  quantityReceived: z.coerce.number().min(0).max(99_999_999.99),
  notes: z.string().trim().max(2000).nullable().optional(),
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
  taxProfileId?: string | null;
  taxRate?: number;
  taxAmount: number;
  withholdingRate?: number;
  withholdingAmount?: number;
  netPayable?: number;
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
