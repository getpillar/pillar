import { z } from "zod";

export const PaymentApplicationLineItemSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string().uuid(),
  paymentApplicationId: z.string().uuid(),
  budgetItemId: z.string().uuid().nullable(),
  description: z.string().min(1),
  scheduledValue: z.number().min(0),
  workCompletedFromPrevious: z.number().min(0),
  workCompletedThisPeriod: z.number().min(0),
  materialsPresentlyStored: z.number().min(0),
  totalCompletedAndStored: z.number().min(0),
  percentageComplete: z.number().min(0).max(100),
  balanceToFinish: z.number().min(0),
  retainage: z.number().min(0),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const PaymentApplicationStatusSchema = z.enum([
  "draft",
  "submitted",
  "approved",
  "rejected",
  "paid",
]);

export type PaymentApplicationStatus = z.infer<
  typeof PaymentApplicationStatusSchema
>;

export const PaymentApplicationSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string().uuid(),
  projectId: z.string().uuid(),
  subcontractorId: z.string().uuid().nullable(),
  applicationNumber: z.number().min(1),
  periodStart: z.string().datetime(),
  periodEnd: z.string().datetime(),
  dateOfApplication: z.string().datetime(),
  originalContractSum: z.number().min(0),
  netChangeByChangeOrders: z.number(),
  contractSumToDate: z.number().min(0),
  totalCompletedAndStored: z.number().min(0),
  retainagePercentage: z.number().min(0).max(100),
  totalRetainage: z.number().min(0),
  totalEarnedLessRetainage: z.number().min(0),
  lessPreviousCertificates: z.number().min(0),
  currentPaymentDue: z.number(),
  taxProfileId: z.string().uuid().nullable().optional(),
  taxAmount: z.number().min(0).optional(),
  withholdingAmount: z.number().min(0).optional(),
  netPayable: z.number().optional(),
  balanceToFinish: z.number().min(0),
  status: PaymentApplicationStatusSchema,
  pdfDocumentUrl: z.string().url().nullable(),
  paidAt: z.string().datetime().nullable().optional(),
  paymentMethod: z.string().nullable().optional(),
  paymentReference: z.string().nullable().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  lineItems: z.array(PaymentApplicationLineItemSchema).optional(),
});

export const CreatePaymentApplicationSchema = z.object({
  projectId: z.string().uuid(),
  subcontractorId: z.string().uuid().optional(),
  applicationNumber: z.number().min(1),
  periodStart: z.string().datetime(),
  periodEnd: z.string().datetime(),
  dateOfApplication: z.string().datetime(),
  retainagePercentage: z.number().min(0).max(100),
  taxProfileId: z.string().uuid().optional().nullable(),
  lineItems: z.array(
    z.object({
      budgetItemId: z.string().uuid().optional(),
      description: z.string().min(1),
      scheduledValue: z.number().min(0),
      workCompletedFromPrevious: z.number().min(0),
      workCompletedThisPeriod: z.number().min(0),
      materialsPresentlyStored: z.number().min(0),
    }),
  ),
});

export const UpdatePaymentApplicationStatusSchema = z.object({
  status: PaymentApplicationStatusSchema,
  paymentMethod: z
    .enum(["check", "ach", "wire", "credit_card", "other"])
    .optional(),
  paymentReference: z.string().min(1).optional(),
  checkNumber: z.string().min(1).optional(),
  paymentDate: z.string().datetime().optional(),
  amount: z.number().positive().optional(),
  notes: z.string().optional(),
});

export const PayPaymentApplicationSchema = z
  .object({
    paymentMethod: z
      .enum(["check", "ach", "wire", "credit_card", "other"])
      .default("check"),
    paymentReference: z.string().min(1).optional(),
    checkNumber: z.string().min(1).optional(),
    paymentDate: z.string().datetime().optional(),
    amount: z.number().positive().optional(),
    notes: z.string().optional(),
  })
  .refine((data) => Boolean(data.paymentReference || data.checkNumber), {
    message: "Either paymentReference or checkNumber must be provided",
    path: ["paymentReference"],
  });

export type PaymentApplication = z.infer<typeof PaymentApplicationSchema>;
export type PaymentApplicationLineItem = z.infer<
  typeof PaymentApplicationLineItemSchema
>;
export type CreatePaymentApplication = z.infer<
  typeof CreatePaymentApplicationSchema
>;
export type UpdatePaymentApplicationStatus = z.infer<
  typeof UpdatePaymentApplicationStatusSchema
>;
export type PayPaymentApplication = z.infer<typeof PayPaymentApplicationSchema>;
