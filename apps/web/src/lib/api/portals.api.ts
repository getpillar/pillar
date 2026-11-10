import { api } from "@/lib/api/core";
import type {
  ClientPortalProjectOverview,
  ClientPortalProgress,
  ClientPortalPhoto,
  ClientPortalUpdate,
  ClientPortalBudget,
  ClientAccessConfig,
  CustomerLoginInput,
  CustomerRegisterInput,
  CustomerProfile,
  CustomerDashboardData,
  CustomerTicket,
  CustomerTicketMessage,
  CustomerTicketQueryInput,
  CreateCustomerTicketInput,
  ReplyCustomerTicketInput,
  CloseCustomerTicketInput,
  CustomerWarrantyClaim,
  CustomerWarrantyClaimQueryInput,
  CreateWarrantyClaimInput,
} from "@pillar/shared";

export interface PaginationResponseMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface PaginatedCustomerTicketsResponse {
  success: boolean;
  data: CustomerTicket[];
  pagination: PaginationResponseMeta;
}

export interface PaginatedCustomerWarrantyClaimsResponse {
  success: boolean;
  data: CustomerWarrantyClaim[];
  pagination: PaginationResponseMeta;
}

export const clientPortalApi = {
  // Access Management (Project Team)
  enable: (projectId: string) =>
    api.post<{ success: boolean; data: ClientAccessConfig }>(
      `/client/projects/${projectId}/enable`,
    ),
  disable: (projectId: string) =>
    api.post<{ success: boolean; data: boolean }>(
      `/client/projects/${projectId}/disable`,
    ),
  regenerate: (projectId: string) =>
    api.post<{ success: boolean; data: ClientAccessConfig }>(
      `/client/projects/${projectId}/regenerate`,
    ),

  // Public View Links (Clients)
  getOverview: (token: string) =>
    api.get<{ success: boolean; data: ClientPortalProjectOverview }>(
      `/client/view/${token}`,
    ),
  getProgress: (token: string) =>
    api.get<{ success: boolean; data: ClientPortalProgress }>(
      `/client/view/${token}/progress`,
    ),
  getPhotos: (token: string, params?: { category?: string; limit?: number }) =>
    api.get<{ success: boolean; data: ClientPortalPhoto[] }>(
      `/client/view/${token}/photos`,
      { params },
    ),
  getTimeline: (token: string) =>
    api.get<{ success: boolean; data: unknown }>(
      `/client/view/${token}/timeline`,
    ),
  getUpdates: (token: string, params?: { limit?: number }) =>
    api.get<{ success: boolean; data: ClientPortalUpdate[] }>(
      `/client/view/${token}/updates`,
      { params },
    ),
  getBudget: (token: string) =>
    api.get<{ success: boolean; data: ClientPortalBudget }>(
      `/client/view/${token}/budget`,
    ),
};

export const customerAuthApi = {
  login: (data: CustomerLoginInput & { tenantId: string }) =>
    api.post<{
      success: boolean;
      data: {
        token: string;
        customer: {
          id: string;
          email: string;
          firstName: string;
          lastName: string;
        };
      };
    }>(
      "/customer/auth/login",
      { email: data.email, password: data.password },
      { headers: { "X-Tenant-ID": data.tenantId } },
    ),

  register: (data: CustomerRegisterInput & { tenantId: string }) =>
    api.post<{ success: boolean; data: { id: string; email: string } }>(
      "/customer/auth/register",
      data,
      { headers: { "X-Tenant-ID": data.tenantId } },
    ),

  getMe: () =>
    api.get<{ success: boolean; data: CustomerProfile }>("/customer/auth/me"),
};

export const customerPortalApi = {
  getDashboard: () =>
    api.get<{ success: boolean; data: CustomerDashboardData }>(
      "/customer/dashboard",
    ),

  getTickets: (params?: CustomerTicketQueryInput) =>
    api.get<PaginatedCustomerTicketsResponse>("/customer/tickets", { params }),

  getTicketById: (id: string) =>
    api.get<{ success: boolean; data: CustomerTicket }>(
      `/customer/tickets/${id}`,
    ),

  createTicket: (data: CreateCustomerTicketInput) =>
    api.post<{ success: boolean; data: CustomerTicket }>(
      "/customer/tickets",
      data,
    ),

  replyTicket: (id: string, data: ReplyCustomerTicketInput) =>
    api.post<{ success: boolean; data: CustomerTicketMessage }>(
      `/customer/tickets/${id}/reply`,
      data,
    ),

  closeTicket: (id: string, data?: CloseCustomerTicketInput) =>
    api.patch<{ success: boolean; data: CustomerTicket }>(
      `/customer/tickets/${id}/close`,
      data ?? {},
    ),

  getWarrantyClaims: (params?: CustomerWarrantyClaimQueryInput) =>
    api.get<PaginatedCustomerWarrantyClaimsResponse>(
      "/customer/warranty-claims",
      { params },
    ),

  getWarrantyClaimById: (id: string) =>
    api.get<{ success: boolean; data: CustomerWarrantyClaim }>(
      `/customer/warranty-claims/${id}`,
    ),

  createWarrantyClaim: (data: CreateWarrantyClaimInput) =>
    api.post<{ success: boolean; data: CustomerWarrantyClaim }>(
      "/customer/warranty-claims",
      data,
    ),
};
