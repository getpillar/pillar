import { z } from "zod";

// ==========================================
// CUSTOMER AUTH
// ==========================================
export const CustomerLoginSchema = z.object({
  email: z.string().email(),
  password: z.string(),
});
export type CustomerLoginInput = z.infer<typeof CustomerLoginSchema>;

export const CustomerRegisterSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  phone: z.string().optional(),
});
export type CustomerRegisterInput = z.infer<typeof CustomerRegisterSchema>;

// ==========================================
// CUSTOMER TICKETS
// ==========================================
export const CreateCustomerTicketSchema = z.object({
  subject: z.string().min(5),
  category: z.string(), // "general", "payment", "construction", "document"
  priority: z.string().optional(),
  message: z.string().min(10),
});
export type CreateCustomerTicketInput = z.infer<
  typeof CreateCustomerTicketSchema
>;

export const ReplyCustomerTicketSchema = z.object({
  message: z.string().min(1),
  attachments: z.array(z.string()).optional(),
});
export type ReplyCustomerTicketInput = z.infer<
  typeof ReplyCustomerTicketSchema
>;

// ==========================================
// WARRANTY CLAIMS
// ==========================================
export const CreateWarrantyClaimSchema = z.object({
  unitId: z.string().uuid(),
  title: z.string().min(5),
  description: z.string().min(10),
  attachments: z.array(z.string()).optional(),
});
export type CreateWarrantyClaimInput = z.infer<
  typeof CreateWarrantyClaimSchema
>;
