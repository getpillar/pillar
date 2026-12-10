import {
  createVendorPerformanceLogSchema,
  discrepancySeveritySchema,
  discrepancyStatusSchema,
  discrepancyTypeSchema,
  performanceCategorySchema,
  purchaseOrderStatusSchema,
  vendorInvoiceMatchStatusSchema,
} from "@pillar/shared";
import { z } from "zod";
import { paginationQuerySchema } from "@/common/schemas/common.schema.js";

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

const isValidCalendarDate = (value: string): boolean => {
  const match = DATE_ONLY_REGEX.exec(value);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    return (
      parsed.getUTCFullYear() === year &&
      parsed.getUTCMonth() === month - 1 &&
      parsed.getUTCDate() === day
    );
  }
  return !Number.isNaN(Date.parse(value));
};

const toUtcTimestamp = (value: string): number =>
  DATE_ONLY_REGEX.test(value)
    ? Date.parse(`${value}T00:00:00.000Z`)
    : Date.parse(value);

const booleanQuerySchema = z.preprocess((val) => {
  if (val === "true" || val === true) return true;
  if (val === "false" || val === false) return false;
  return val;
}, z.boolean());

export const procurementDateSchema = z
  .string()
  .trim()
  .datetime({ offset: true })
  .or(
    z
      .string()
      .trim()
      .regex(
        DATE_ONLY_REGEX,
        "Invalid date format (expected YYYY-MM-DD or ISO-8601 datetime)",
      ),
  )
  .refine(isValidCalendarDate, { message: "Invalid calendar date" });

export const BID_PACKAGE_STATUSES = [
  "DRAFT",
  "OPEN",
  "CLOSED",
  "AWARDED",
] as const;
export const bidPackageStatusSchema = z.enum(BID_PACKAGE_STATUSES);

export const BID_STATUSES = [
  "SUBMITTED",
  "UNDER_REVIEW",
  "REJECTED",
  "AWARDED",
] as const;
export const bidStatusSchema = z.enum(BID_STATUSES);

// Route Parameter Schemas

export const poItemParamSchema = z.object({
  id: z.string().uuid("Invalid purchase order ID"),
  itemId: z.string().uuid("Invalid purchase order item ID"),
});
export type PoItemParam = z.infer<typeof poItemParamSchema>;

export const poInvoiceParamSchema = z.object({
  id: z.string().uuid("Invalid purchase order ID"),
  invoiceId: z.string().uuid("Invalid vendor invoice ID"),
});
export type PoInvoiceParam = z.infer<typeof poInvoiceParamSchema>;

export const vendorIdParamSchema = z.object({
  vendorId: z.string().uuid("Invalid vendor ID"),
});
export type VendorIdParam = z.infer<typeof vendorIdParamSchema>;

export const bidPackageIdParamSchema = z.object({
  projectId: z.string().uuid("Invalid project ID"),
  id: z.string().uuid("Invalid bid package ID"),
});
export type BidPackageIdParam = z.infer<typeof bidPackageIdParamSchema>;

export const bidIdParamSchema = z.object({
  bidId: z.string().uuid("Invalid bid ID"),
});
export type BidIdParam = z.infer<typeof bidIdParamSchema>;

export const adjustmentIdParamSchema = z.object({
  adjustmentId: z.string().uuid("Invalid adjustment ID"),
});
export type AdjustmentIdParam = z.infer<typeof adjustmentIdParamSchema>;

// Query Schemas

export const purchaseOrderListQuerySchema = paginationQuerySchema.extend({
  status: purchaseOrderStatusSchema.optional(),
  vendorId: z.string().uuid("Invalid vendor ID").optional(),
  search: z.string().trim().max(200).optional(),
});
export type PurchaseOrderListQuery = z.infer<
  typeof purchaseOrderListQuerySchema
>;

export const vendorListQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(200).optional(),
  category: z.string().trim().max(100).optional(),
  isActive: booleanQuerySchema.optional(),
  includeInactive: booleanQuerySchema.optional(),
});
export type VendorListQuery = z.infer<typeof vendorListQuerySchema>;

export const vendorRiskLogsQuerySchema = paginationQuerySchema.extend({
  category: performanceCategorySchema.optional(),
});
export type VendorRiskLogsQuery = z.infer<typeof vendorRiskLogsQuerySchema>;

export const vendorLeaderboardQuerySchema = paginationQuerySchema.extend({
  riskCategory: z.enum(["low", "medium", "high", "critical"]).optional(),
  category: z.string().trim().max(100).optional(),
  search: z.string().trim().max(200).optional(),
});
export type VendorLeaderboardQuery = z.infer<
  typeof vendorLeaderboardQuerySchema
>;

export const bidPackageListQuerySchema = paginationQuerySchema.extend({
  status: bidPackageStatusSchema.optional(),
  search: z.string().trim().max(200).optional(),
});
export type BidPackageListQuery = z.infer<typeof bidPackageListQuerySchema>;

const optionalBoundedPageSchema = z
  .union([z.string(), z.number()])
  .transform(Number)
  .pipe(z.number().int().min(1))
  .optional();

const optionalBoundedLimitSchema = z
  .union([z.string(), z.number()])
  .transform(Number)
  .pipe(z.number().int().min(1).max(100))
  .optional();

export const vendorInvoiceListQuerySchema = z.object({
  page: optionalBoundedPageSchema,
  limit: optionalBoundedLimitSchema,
  purchaseOrderId: z.string().uuid("Invalid purchase order ID").optional(),
  matchStatus: vendorInvoiceMatchStatusSchema.optional(),
});
export type VendorInvoiceListQuery = z.infer<
  typeof vendorInvoiceListQuerySchema
>;

export const vendorPoInvoiceListQuerySchema = vendorInvoiceListQuerySchema.omit(
  {
    purchaseOrderId: true,
  },
);
export type VendorPoInvoiceListQuery = z.infer<
  typeof vendorPoInvoiceListQuerySchema
>;

export const discrepancyListQuerySchema = paginationQuerySchema.extend({
  status: discrepancyStatusSchema.optional(),
  severity: discrepancySeveritySchema.optional(),
  discrepancyType: discrepancyTypeSchema.optional(),
  purchaseOrderId: z.string().uuid("Invalid purchase order ID").optional(),
});
export type DiscrepancyListQuery = z.infer<typeof discrepancyListQuerySchema>;

// Body Schemas

export const changePurchaseOrderStatusSchema = z.object({
  status: purchaseOrderStatusSchema,
  notes: z.string().trim().max(2000).optional(),
});
export type ChangePurchaseOrderStatusDTO = z.infer<
  typeof changePurchaseOrderStatusSchema
>;

export const receivePurchaseOrderItemsSchema = z.object({
  items: z
    .array(
      z.object({
        itemId: z.string().uuid("Invalid item ID"),
        quantityReceived: z.number().finite().min(0).max(99_999_999.99),
        notes: z.string().trim().max(2000).optional(),
      }),
    )
    .min(1, "At least one item is required")
    .max(500),
});
export type ReceivePurchaseOrderItemsDTO = z.infer<
  typeof receivePurchaseOrderItemsSchema
>;

const vendorInvoiceLineItemSchema = z.object({
  poItemId: z.string().uuid("Invalid purchase order item ID").optional(),
  description: z.string().trim().min(1, "Description is required").max(500),
  quantityInvoiced: z
    .number()
    .finite()
    .positive("Quantity invoiced must be positive")
    .max(99_999_999.99),
  unitCostInvoiced: z
    .number()
    .finite()
    .min(0, "Unit cost invoiced must be non-negative")
    .max(999_999_999_999.99),
});

const basePoVendorInvoiceBodyObjectSchema = z.object({
  projectId: z.string().uuid("Invalid project ID"),
  vendorId: z.string().uuid("Invalid vendor ID").optional(),
  invoiceNumber: z
    .string()
    .trim()
    .min(1, "Invoice number is required")
    .max(100),
  invoiceDate: procurementDateSchema,
  dueDate: procurementDateSchema.optional(),
  taxProfileId: z.string().uuid("Invalid tax profile ID").optional().nullable(),
  taxAmount: z.number().finite().min(0).max(999_999_999_999.99).optional(),
  withholdingRate: z.number().finite().min(0).max(100).optional(),
  lineItems: z
    .array(vendorInvoiceLineItemSchema)
    .min(1, "At least one invoice line item is required")
    .max(500),
});

const validateInvoiceDueDateOrder = (
  data: { invoiceDate: string; dueDate?: string },
  ctx: z.RefinementCtx,
) => {
  if (
    data.dueDate &&
    toUtcTimestamp(data.dueDate) < toUtcTimestamp(data.invoiceDate)
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["dueDate"],
      message: "Due date cannot be earlier than invoice date",
    });
  }
};

export const createPoVendorInvoiceBodySchema =
  basePoVendorInvoiceBodyObjectSchema.superRefine(validateInvoiceDueDateOrder);
export type CreatePoVendorInvoiceBodyDTO = z.infer<
  typeof createPoVendorInvoiceBodySchema
>;

export const createVendorInvoiceBodySchema = basePoVendorInvoiceBodyObjectSchema
  .extend({
    purchaseOrderId: z.string().uuid("Invalid purchase order ID"),
  })
  .superRefine(validateInvoiceDueDateOrder);
export type CreateVendorInvoiceBodyDTO = z.infer<
  typeof createVendorInvoiceBodySchema
>;

export const resolveDiscrepancyBodySchema = z.object({
  status: z.enum(["RESOLVED", "WAIVED"]),
  notes: z.string().trim().max(2000).optional(),
});
export type ResolveDiscrepancyBodyDTO = z.infer<
  typeof resolveDiscrepancyBodySchema
>;

export const createVendorLogBodySchema =
  createVendorPerformanceLogSchema.extend({
    vendorId: z.string().uuid("Invalid vendor ID").optional(),
  });
export type CreateVendorLogBodyDTO = z.infer<typeof createVendorLogBodySchema>;

export const createBidPackageBodySchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(255),
  scopeOfWork: z.string().trim().max(10_000).optional(),
  dueDate: procurementDateSchema.optional(),
  items: z
    .array(
      z.object({
        description: z
          .string()
          .trim()
          .min(1, "Description is required")
          .max(500),
        estimatedQuantity: z
          .number()
          .finite()
          .positive()
          .max(999_999_999_999.99)
          .optional(),
        unit: z.string().trim().max(50).optional(),
      }),
    )
    .min(1, "At least one bid package item is required")
    .max(500),
});
export type CreateBidPackageBodyDTO = z.infer<
  typeof createBidPackageBodySchema
>;

export const addLevelingAdjustmentBodySchema = z.object({
  bidPackageItemId: z.string().uuid("Invalid bid package item ID").optional(),
  amount: z.number().finite().min(-999_999_999_999.99).max(999_999_999_999.99),
  reason: z.string().trim().min(1, "Reason is required").max(500),
});
export type AddLevelingAdjustmentBodyDTO = z.infer<
  typeof addLevelingAdjustmentBodySchema
>;
