import { z } from "zod";

export const PaymentMethodSchema = z.enum(["check", "ach", "wire_transfer"]);
export type PaymentMethod = z.infer<typeof PaymentMethodSchema>;

export const CheckRunStatusSchema = z.enum([
  "draft",
  "review",
  "approved",
  "processing",
  "completed",
  "void",
]);
export type CheckRunStatus = z.infer<typeof CheckRunStatusSchema>;

export const PayeeTypeSchema = z.enum(["vendor", "subcontractor", "worker"]);
export type PayeeType = z.infer<typeof PayeeTypeSchema>;

export const CheckRunItemStatusSchema = z.enum([
  "pending",
  "printed",
  "mailed",
  "cleared",
  "void",
  "returned",
]);
export type CheckRunItemStatus = z.infer<typeof CheckRunItemStatusSchema>;

export interface CheckRunDTO {
  id: string;
  tenantId: string;
  runNumber: string;
  title: string;
  runDate: string | Date;
  paymentMethod: PaymentMethod;
  bankAccount: string | null;
  totalItems: number;
  totalAmount: number | string;
  status: CheckRunStatus;
  createdBy: string;
  approvedBy: string | null;
  approvedAt: string | Date | null;
  processedAt: string | Date | null;
  completedAt: string | Date | null;
  notes: string | null;
  createdAt: string | Date;
  updatedAt: string | Date;
  items?: CheckRunItemDTO[];
}

export interface CheckRunItemDTO {
  id: string;
  checkRunId: string;
  payeeType: PayeeType;
  payeeId: string;
  payeeName: string;
  amount: number | string;
  description: string;
  checkNumber: string | null;
  memo: string | null;
  sourceType: string | null;
  sourceId: string | null;
  status: CheckRunItemStatus;
  clearedAt: string | Date | null;
  voidedAt: string | Date | null;
  voidReason: string | null;
  invoiceNumbers: string | null;
  sortOrder: number;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export const CreateCheckRunSchema = z.object({
  title: z.string().min(1),
  runDate: z.string(),
  paymentMethod: PaymentMethodSchema.default("check"),
  bankAccount: z.string().optional(),
  notes: z.string().optional(),
});
export type CreateCheckRunPayload = z.infer<typeof CreateCheckRunSchema>;

export const AddCheckRunItemSchema = z.object({
  payeeType: PayeeTypeSchema,
  payeeId: z.string(),
  payeeName: z.string().min(1),
  amount: z.number().positive(),
  description: z.string().min(1),
  checkNumber: z.string().optional(),
  memo: z.string().optional(),
  sourceType: z.string().optional(),
  sourceId: z.string().optional(),
  invoiceNumbers: z.string().optional(),
});
export type AddCheckRunItemPayload = z.infer<typeof AddCheckRunItemSchema>;

export const UpdateCheckRunItemSchema = z.object({
  amount: z.number().positive().optional(),
  description: z.string().optional(),
  checkNumber: z.string().optional(),
  memo: z.string().optional(),
  status: CheckRunItemStatusSchema.optional(),
  invoiceNumbers: z.string().optional(),
});
export type UpdateCheckRunItemPayload = z.infer<
  typeof UpdateCheckRunItemSchema
>;

export const BulkAddItemsSchema = z.object({
  items: z.array(AddCheckRunItemSchema),
});
export type BulkAddItemsPayload = z.infer<typeof BulkAddItemsSchema>;

export interface PendingPayable {
  id: string;
  sourceType: string;
  sourceId: string;
  payeeType: PayeeType;
  payeeId: string;
  payeeName: string;
  amount: number;
  description: string;
  dueDate: Date | string;
  invoiceNumbers?: string;
}
