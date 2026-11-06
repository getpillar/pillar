import { z } from "zod";

export const CustomerLoginSchema = z.object({
  email: z.string().email("Invalid email address"),
  password: z.string().min(1, "Password is required"),
});
export type CustomerLoginInput = z.infer<typeof CustomerLoginSchema>;

export const CustomerRegisterSchema = z.object({
  email: z.string().email("Invalid email address"),
  password: z.string().min(8, "Password must be at least 8 characters"),
  firstName: z.string().min(1, "First name is required"),
  lastName: z.string().min(1, "Last name is required"),
  phone: z.string().optional(),
});
export type CustomerRegisterInput = z.infer<typeof CustomerRegisterSchema>;

export interface CustomerProfile {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone?: string | null;
  profilePicture?: string | null;
  tenantId: string;
  tenantName?: string;
  tenantSlug?: string;
  isActive: boolean;
  lastLoginAt?: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export const CUSTOMER_TICKET_STATUSES = [
  "open",
  "in_progress",
  "resolved",
  "closed",
] as const;
export type CustomerTicketStatus = (typeof CUSTOMER_TICKET_STATUSES)[number];

export const CUSTOMER_TICKET_CATEGORIES = [
  "general",
  "payment",
  "construction",
  "document",
  "warranty",
  "other",
] as const;
export type CustomerTicketCategory =
  (typeof CUSTOMER_TICKET_CATEGORIES)[number];

export const CUSTOMER_TICKET_PRIORITIES = [
  "low",
  "medium",
  "high",
  "urgent",
] as const;
export type CustomerTicketPriority =
  (typeof CUSTOMER_TICKET_PRIORITIES)[number];

export const CreateCustomerTicketSchema = z.object({
  subject: z.string().min(5, "Subject must be at least 5 characters"),
  category: z.string(), // "general", "payment", "construction", "document"
  priority: z.enum(CUSTOMER_TICKET_PRIORITIES).optional(),
  message: z.string().min(10, "Message must be at least 10 characters"),
});
export type CreateCustomerTicketInput = z.infer<
  typeof CreateCustomerTicketSchema
>;

export const ReplyCustomerTicketSchema = z.object({
  message: z.string().min(1, "Message cannot be empty"),
  attachments: z.array(z.string()).optional(),
});
export type ReplyCustomerTicketInput = z.infer<
  typeof ReplyCustomerTicketSchema
>;

export const CustomerTicketQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(CUSTOMER_TICKET_STATUSES).optional(),
  category: z.string().optional(),
});
export type CustomerTicketQueryInput = z.infer<
  typeof CustomerTicketQuerySchema
>;

export const CloseCustomerTicketSchema = z.object({
  reason: z.string().optional(),
});
export type CloseCustomerTicketInput = z.infer<
  typeof CloseCustomerTicketSchema
>;

export const WARRANTY_CLAIM_STATUSES = [
  "submitted",
  "reviewing",
  "approved",
  "rejected",
  "resolved",
] as const;
export type WarrantyClaimStatus = (typeof WARRANTY_CLAIM_STATUSES)[number];

export const CreateWarrantyClaimSchema = z.object({
  unitId: z.string().uuid("Invalid unit ID"),
  title: z.string().min(5, "Title must be at least 5 characters"),
  description: z.string().min(10, "Description must be at least 10 characters"),
  attachments: z.array(z.string()).optional(),
});
export type CreateWarrantyClaimInput = z.infer<
  typeof CreateWarrantyClaimSchema
>;

export const CustomerWarrantyClaimQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(WARRANTY_CLAIM_STATUSES).optional(),
});
export type CustomerWarrantyClaimQueryInput = z.infer<
  typeof CustomerWarrantyClaimQuerySchema
>;
