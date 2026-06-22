import { z } from "zod";

export const materialItemSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string().uuid(),
  projectId: z.string().uuid(),
  sku: z.string().min(1),
  name: z.string().min(1),
  description: z.string().nullable().optional(),
  category: z.string().min(1),
  qrCode: z.string().nullable().optional(),
  barcode: z.string().nullable().optional(),
  unitOfMeasure: z.string().min(1),
  quantityOnHand: z.number().or(z.string().transform(Number)),
  quantityReserved: z.number().or(z.string().transform(Number)),
  minimumStock: z
    .number()
    .or(z.string().transform(Number))
    .nullable()
    .optional(),
  unitCost: z.number().or(z.string().transform(Number)).nullable().optional(),
  totalValue: z.number().or(z.string().transform(Number)).nullable().optional(),
  storageLocation: z.string().nullable().optional(),
  vendorId: z.string().uuid().nullable().optional(),
  purchaseOrderId: z.string().uuid().nullable().optional(),
  status: z.enum([
    "in_stock",
    "low_stock",
    "out_of_stock",
    "on_order",
    "discontinued",
  ]),
  notes: z.string().nullable().optional(),
  isActive: z.boolean(),
  createdBy: z.string().nullable().optional(),
  createdAt: z.string().or(z.date()),
  updatedAt: z.string().or(z.date()),
});

export const createMaterialItemSchema = materialItemSchema
  .omit({
    id: true,
    tenantId: true,
    quantityOnHand: true,
    quantityReserved: true,
    totalValue: true,
    status: true,
    isActive: true,
    createdBy: true,
    createdAt: true,
    updatedAt: true,
  })
  .extend({
    qrCode: z.string().optional(),
  });

export const updateMaterialItemSchema = createMaterialItemSchema.partial();

export const materialTransactionSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string().uuid(),
  materialItemId: z.string().uuid(),
  transactionType: z.enum([
    "delivery",
    "usage",
    "return",
    "waste",
    "adjustment",
    "transfer",
  ]),
  quantity: z.number().or(z.string().transform(Number)),
  previousQty: z.number().or(z.string().transform(Number)),
  newQty: z.number().or(z.string().transform(Number)),
  referenceNumber: z.string().nullable().optional(),
  location: z.string().nullable().optional(),
  taskDescription: z.string().nullable().optional(),
  fromProjectId: z.string().uuid().nullable().optional(),
  toProjectId: z.string().uuid().nullable().optional(),
  photoUrl: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  performedBy: z.string(),
  performedAt: z.string().or(z.date()),
  createdAt: z.string().or(z.date()),
});

export const createMaterialTransactionSchema = materialTransactionSchema.omit({
  id: true,
  tenantId: true,
  previousQty: true,
  newQty: true,
  performedBy: true,
  performedAt: true,
  createdAt: true,
});

export const inventorySummarySchema = z.object({
  totalItems: z.number(),
  totalValue: z.number(),
  lowStockCount: z.number(),
  wasteThisMonth: z.number(),
});

export type MaterialItem = z.infer<typeof materialItemSchema>;
export type CreateMaterialItemInput = z.infer<typeof createMaterialItemSchema>;
export type UpdateMaterialItemInput = z.infer<typeof updateMaterialItemSchema>;
export type MaterialTransaction = z.infer<typeof materialTransactionSchema>;
export type CreateMaterialTransactionInput = z.infer<
  typeof createMaterialTransactionSchema
>;
export type InventorySummary = z.infer<typeof inventorySummarySchema>;
