import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customerAuthApi, customerPortalApi } from "@/lib/api/portals.api";
import { customerKeys } from "@/lib/query-keys";
import { useCustomerAuthStore } from "@/features/portals/customer/stores/customerAuth.store";
import type {
  CustomerLoginInput,
  CustomerRegisterInput,
  CustomerTicketQueryInput,
  CreateCustomerTicketInput,
  ReplyCustomerTicketInput,
  CloseCustomerTicketInput,
  CustomerWarrantyClaimQueryInput,
  CreateWarrantyClaimInput,
} from "@pillar/shared";

// ==========================================
// Customer Auth & Session Hooks
// ==========================================

export const useCustomerProfile = () => {
  return useQuery({
    queryKey: customerKeys.profile(),
    queryFn: async () => {
      const res = await customerAuthApi.getMe();
      if (res.data.data) {
        useCustomerAuthStore.getState().setCustomer(res.data.data);
      }
      return res.data.data;
    },
    staleTime: 5 * 60 * 1000,
  });
};

export const useCustomerLogin = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CustomerLoginInput & { tenantId: string }) =>
      customerAuthApi.login(data).then((res) => res.data.data),
    onSuccess: (data, variables) => {
      useCustomerAuthStore
        .getState()
        .setCustomerAuth(data.customer, data.token, variables.tenantId);
      queryClient.invalidateQueries({ queryKey: customerKeys.all });
    },
  });
};

export const useCustomerRegister = () => {
  return useMutation({
    mutationFn: (data: CustomerRegisterInput & { tenantId: string }) =>
      customerAuthApi.register(data).then((res) => res.data.data),
  });
};

// ==========================================
// Customer Dashboard Hooks
// ==========================================

export const useCustomerDashboard = () => {
  return useQuery({
    queryKey: customerKeys.dashboard(),
    queryFn: () =>
      customerPortalApi.getDashboard().then((res) => res.data.data),
  });
};

// ==========================================
// Customer Support Ticket Hooks
// ==========================================

export const useCustomerTickets = (query?: CustomerTicketQueryInput) => {
  return useQuery({
    queryKey: customerKeys.ticketList(query as Record<string, unknown>),
    queryFn: () =>
      customerPortalApi.getTickets(query).then((res) => res.data.data),
  });
};

export const useCustomerTicketsPaginated = (
  query?: CustomerTicketQueryInput,
) => {
  return useQuery({
    queryKey: [
      ...customerKeys.ticketList(query as Record<string, unknown>),
      "paginated",
    ],
    queryFn: () => customerPortalApi.getTickets(query).then((res) => res.data),
  });
};

export const useCustomerTicket = (id?: string) => {
  return useQuery({
    queryKey: customerKeys.ticketDetail(id!),
    queryFn: () =>
      customerPortalApi.getTicketById(id!).then((res) => res.data.data),
    enabled: !!id,
  });
};

export const useCreateCustomerTicket = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateCustomerTicketInput) =>
      customerPortalApi.createTicket(data).then((res) => res.data.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: customerKeys.tickets() });
    },
  });
};

export const useReplyCustomerTicket = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: ReplyCustomerTicketInput;
    }) => customerPortalApi.replyTicket(id, data).then((res) => res.data.data),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: customerKeys.tickets() });
      queryClient.invalidateQueries({
        queryKey: customerKeys.ticketDetail(variables.id),
      });
    },
  });
};

export const useCloseCustomerTicket = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data?: CloseCustomerTicketInput;
    }) => customerPortalApi.closeTicket(id, data).then((res) => res.data.data),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: customerKeys.tickets() });
      queryClient.invalidateQueries({
        queryKey: customerKeys.ticketDetail(variables.id),
      });
    },
  });
};

// ==========================================
// Customer Warranty Claim Hooks
// ==========================================

export const useWarrantyClaims = (query?: CustomerWarrantyClaimQueryInput) => {
  return useQuery({
    queryKey: customerKeys.warrantyClaimList(query as Record<string, unknown>),
    queryFn: () =>
      customerPortalApi.getWarrantyClaims(query).then((res) => res.data.data),
  });
};

export const useWarrantyClaimsPaginated = (
  query?: CustomerWarrantyClaimQueryInput,
) => {
  return useQuery({
    queryKey: [
      ...customerKeys.warrantyClaimList(query as Record<string, unknown>),
      "paginated",
    ],
    queryFn: () =>
      customerPortalApi.getWarrantyClaims(query).then((res) => res.data),
  });
};

export const useWarrantyClaim = (id?: string) => {
  return useQuery({
    queryKey: customerKeys.warrantyClaimDetail(id!),
    queryFn: () =>
      customerPortalApi.getWarrantyClaimById(id!).then((res) => res.data.data),
    enabled: !!id,
  });
};

export const useCreateWarrantyClaim = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateWarrantyClaimInput) =>
      customerPortalApi.createWarrantyClaim(data).then((res) => res.data.data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: customerKeys.warrantyClaims(),
      });
    },
  });
};
