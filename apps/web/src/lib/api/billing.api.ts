import { api } from "@/lib/api/core";
import type {
  PlanCatalogItem,
  TenantBillingSummary,
  CreateCheckoutSessionRequest,
  CreateCheckoutSessionResponse,
  CreatePortalSessionResponse,
  BillingInvoiceDTO,
  CancelSubscriptionResponse,
} from "@pillar/shared";

export const billingApi = {
  getPlans: () =>
    api.get<{ success: boolean; data: PlanCatalogItem[] }>("/billing/plans"),

  getSubscription: () =>
    api.get<{ success: boolean; data: TenantBillingSummary }>(
      "/billing/subscription",
    ),

  createCheckoutSession: (data: CreateCheckoutSessionRequest) =>
    api.post<{ success: boolean; data: CreateCheckoutSessionResponse }>(
      "/billing/create-checkout-session",
      data,
    ),

  createPortalSession: (data?: { returnUrl?: string }) =>
    api.post<{ success: boolean; data: CreatePortalSessionResponse }>(
      "/billing/create-portal-session",
      data,
    ),

  getInvoices: (params?: { limit?: number }) =>
    api.get<{ success: boolean; data: BillingInvoiceDTO[] }>(
      "/billing/invoices",
      { params },
    ),

  cancelSubscription: () =>
    api.post<{ success: boolean; data: CancelSubscriptionResponse }>(
      "/billing/cancel-subscription",
    ),

  resumeSubscription: () =>
    api.post<{ success: boolean; data: CancelSubscriptionResponse }>(
      "/billing/resume-subscription",
    ),
};
