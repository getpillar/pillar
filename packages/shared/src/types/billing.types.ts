export type PlanTier = "STARTER" | "PROFESSIONAL" | "ENTERPRISE";

export const PlanTier = {
  STARTER: "STARTER",
  PROFESSIONAL: "PROFESSIONAL",
  ENTERPRISE: "ENTERPRISE",
} as const;

export type SubscriptionStatus =
  | "TRIALING"
  | "ACTIVE"
  | "PAST_DUE"
  | "CANCELED"
  | "UNPAID";

export const SubscriptionStatus = {
  TRIALING: "TRIALING",
  ACTIVE: "ACTIVE",
  PAST_DUE: "PAST_DUE",
  CANCELED: "CANCELED",
  UNPAID: "UNPAID",
} as const;

export type BillingFeatureKey =
  | "pillar_ai"
  | "bim_viewer"
  | "erp_sync"
  | "custom_reports"
  | "sso";

export const BillingFeatureKey = {
  PILLAR_AI: "pillar_ai",
  BIM_VIEWER: "bim_viewer",
  ERP_SYNC: "erp_sync",
  CUSTOM_REPORTS: "custom_reports",
  SSO: "sso",
} as const;

export interface SubscriptionDTO {
  id: string;
  tenantId: string;
  stripeCustomerId: string;
  stripeSubscriptionId?: string | null;
  stripePriceId?: string | null;
  planTier: PlanTier;
  status: SubscriptionStatus;
  seatLimit: number;
  currentPeriodStart: Date | string;
  currentPeriodEnd: Date | string;
  cancelAtPeriodEnd: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface PlanEntitlementDTO {
  id: string;
  planTier: PlanTier;
  featureKey: string;
  isEnabled: boolean;
  limitValue?: number | null;
  createdAt: Date | string;
}

export interface TenantBillingSummary {
  tenantId: string;
  planTier: PlanTier;
  status: SubscriptionStatus;
  seatLimit: number;
  activeSeats: number;
  remainingSeats: number;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: Date | string;
  stripeCustomerId: string;
  entitlements: Record<
    string,
    { isEnabled: boolean; limitValue?: number | null }
  >;
}

export interface CreateCheckoutSessionRequest {
  targetTier: "PROFESSIONAL" | "ENTERPRISE";
  successUrl?: string;
  cancelUrl?: string;
}

export interface CreateCheckoutSessionResponse {
  checkoutUrl: string;
  sessionId: string;
}

export interface CreatePortalSessionResponse {
  portalUrl: string;
}

export interface PlanCatalogItem {
  tier: PlanTier;
  name: string;
  description: string;
  seatLimit: number;
  priceId?: string;
  isCustomPricing: boolean;
  features: Record<string, { isEnabled: boolean; limitValue?: number | null }>;
}

export interface BillingInvoiceDTO {
  id: string;
  number: string | null;
  amountPaid: number;
  amountDue: number;
  currency: string;
  status: string;
  invoicePdf: string | null;
  hostedInvoiceUrl: string | null;
  createdAt: string;
  periodStart: string;
  periodEnd: string;
}

export interface CancelSubscriptionResponse {
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: Date | string;
  status: SubscriptionStatus;
}
