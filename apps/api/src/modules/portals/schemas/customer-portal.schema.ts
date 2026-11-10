import { idParamSchema } from "@/common/schemas/common.schema.js";
import {
  CustomerTicketQuerySchema,
  CreateCustomerTicketSchema,
  ReplyCustomerTicketSchema,
  CloseCustomerTicketSchema,
  CustomerWarrantyClaimQuerySchema,
  CreateWarrantyClaimSchema,
} from "@pillar/shared";

export const customerPortalTags = ["Customer Portal"];

export const customerDashboardRouteSchema = {
  tags: customerPortalTags,
  summary: "Get customer dashboard overview including bookings and milestones",
};

export const customerTicketsQueryRouteSchema = {
  tags: customerPortalTags,
  summary: "List customer tickets with pagination and filtering",
  querystring: CustomerTicketQuerySchema,
};

export const customerTicketDetailRouteSchema = {
  tags: customerPortalTags,
  summary: "Get single customer ticket with full message history",
  params: idParamSchema,
};

export const createCustomerTicketRouteSchema = {
  tags: customerPortalTags,
  summary: "Create a new support ticket",
  body: CreateCustomerTicketSchema,
};

export const replyCustomerTicketRouteSchema = {
  tags: customerPortalTags,
  summary: "Add a message/reply to an existing support ticket",
  params: idParamSchema,
  body: ReplyCustomerTicketSchema,
};

export const closeCustomerTicketRouteSchema = {
  tags: customerPortalTags,
  summary: "Close a customer support ticket",
  params: idParamSchema,
  body: CloseCustomerTicketSchema,
};

export const customerWarrantyClaimsQueryRouteSchema = {
  tags: customerPortalTags,
  summary: "List customer warranty claims with pagination and filtering",
  querystring: CustomerWarrantyClaimQuerySchema,
};

export const customerWarrantyClaimDetailRouteSchema = {
  tags: customerPortalTags,
  summary: "Get single warranty claim details by ID",
  params: idParamSchema,
};

export const createCustomerWarrantyClaimRouteSchema = {
  tags: customerPortalTags,
  summary: "Submit a new warranty claim for an owned unit",
  body: CreateWarrantyClaimSchema,
};

export { idParamSchema };
