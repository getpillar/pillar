import { z } from "zod";

export const LeadSourceEnum = z.enum([
  "website",
  "facebook",
  "instagram",
  "magicbricks",
  "99acres",
  "housing",
  "walk_in",
  "referral",
  "google_ads",
]);
export type LeadSource = z.infer<typeof LeadSourceEnum>;

export const LeadStatusEnum = z.enum([
  "new",
  "contacted",
  "qualified",
  "site_visit",
  "negotiation",
  "booked",
  "lost",
]);
export type LeadStatus = z.infer<typeof LeadStatusEnum>;

export const CreateLeadSchema = z.object({
  name: z.string().min(1).max(255),
  email: z.string().email().optional().or(z.literal("")),
  phone: z.string().min(5).max(50).optional().or(z.literal("")),
  source: LeadSourceEnum.default("walk_in"),
  status: LeadStatusEnum.default("new"),
  interestedUnitType: z.string().max(50).optional(),
  budget: z.number().positive().optional(),
  notes: z.string().optional(),
  projectId: z.string().uuid().optional(),
  assignedToId: z.string().uuid().optional(),
});
export type CreateLeadInput = z.infer<typeof CreateLeadSchema>;

export const UpdateLeadSchema = CreateLeadSchema.partial();
export type UpdateLeadInput = z.infer<typeof UpdateLeadSchema>;

export const CreateBookingSchema = z.object({
  leadId: z.string().uuid(),
  unitId: z.string().uuid(),
  agreementValue: z.number().positive(),
  bookingAmount: z.number().nonnegative(),
});
export type CreateBookingInput = z.infer<typeof CreateBookingSchema>;

export const CreateSiteVisitSchema = z.object({
  leadId: z.string().uuid().optional(),
  scheduledAt: z.string().datetime(),
  assignedToId: z.string().uuid(),
  unitIds: z.array(z.string().uuid()).default([]),
  feedback: z.string().optional(),
});
export type CreateSiteVisitInput = z.infer<typeof CreateSiteVisitSchema>;

export const SiteVisitFilterQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  status: z.string().optional(),
});
export type SiteVisitFilterQuery = z.input<typeof SiteVisitFilterQuerySchema>;
export type ParsedSiteVisitFilterQuery = z.infer<
  typeof SiteVisitFilterQuerySchema
>;

export const CreateLeadActivitySchema = z.object({
  type: z.enum(["call", "email", "whatsapp", "sms", "site_visit", "note"]),
  summary: z.string().min(1),
});
export type CreateLeadActivityInput = z.infer<typeof CreateLeadActivitySchema>;

export const LeadFilterQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  status: z.string().optional(),
  projectId: z.string().uuid().optional(),
  search: z.string().optional(),
  assignedToId: z.string().uuid().optional(),
  source: z.string().optional(),
});
export type LeadFilterQuery = z.input<typeof LeadFilterQuerySchema>;
export type ParsedLeadFilterQuery = z.infer<typeof LeadFilterQuerySchema>;

export const BookingFilterQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  status: z.string().optional(),
  projectId: z.string().uuid().optional(),
  leadId: z.string().uuid().optional(),
  unitId: z.string().uuid().optional(),
  search: z.string().optional(),
});
export type BookingFilterQuery = z.input<typeof BookingFilterQuerySchema>;
export type ParsedBookingFilterQuery = z.infer<typeof BookingFilterQuerySchema>;

export interface PaginatedBookingsResponse {
  items: BookingItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface BookingItem {
  id: string;
  tenantId: string;
  leadId: string;
  unitId: string;
  bookingDate: Date;
  agreementValue: number | string;
  bookingAmount: number | string;
  paymentPlan: unknown;
  status: string;
  cancellationReason: string | null;
  createdAt: Date;
  updatedAt: Date;
  lead?: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
    status: string;
  };
  unit?: {
    id: string;
    unitNumber: string;
    unitType: string;
    status: string;
    carpetArea: number | null;
    floor?: {
      id: string;
      floorNumber: number;
      tower?: {
        id: string;
        name: string;
        projectId: string;
      };
    };
  };
}

export interface PaginatedLeadsResponse {
  items: Lead[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  meta?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface Lead {
  id: string;
  tenantId: string;
  projectId: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  source: string;
  status: string;
  interestedUnitType: string | null;
  budget: number | null;
  assignedToId: string | null;
  score: number;
  lastContactedAt: Date | null;
  nextFollowUpAt: Date | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}
