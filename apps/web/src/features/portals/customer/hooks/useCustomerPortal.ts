import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api/core";
import {
  CustomerLoginInput,
  CustomerRegisterInput,
  CreateCustomerTicketInput,
  ReplyCustomerTicketInput,
  CreateWarrantyClaimInput,
} from "@pillar/shared";

// Simple API definitions using the core API client configured for standard auth
const customerApi = {
  login: (data: CustomerLoginInput & { tenantId: string }) =>
    api
      .post("/api/v1/customer/auth/login", data, {
        headers: { "x-tenant-id": data.tenantId },
      })
      .then((res) => res.data),
  register: (data: CustomerRegisterInput & { tenantId: string }) =>
    api
      .post("/api/v1/customer/auth/register", data, {
        headers: { "x-tenant-id": data.tenantId },
      })
      .then((res) => res.data),

  getDashboard: () =>
    api.get("/api/v1/customer/dashboard").then((res) => res.data),

  getTickets: () => api.get("/api/v1/customer/tickets").then((res) => res.data),
  createTicket: (data: CreateCustomerTicketInput) =>
    api.post("/api/v1/customer/tickets", data).then((res) => res.data),
  replyTicket: (id: string, data: ReplyCustomerTicketInput) =>
    api
      .post(`/api/v1/customer/tickets/${id}/reply`, data)
      .then((res) => res.data),

  getWarrantyClaims: () =>
    api.get("/api/v1/customer/warranty-claims").then((res) => res.data),
  createWarrantyClaim: (data: CreateWarrantyClaimInput) =>
    api.post("/api/v1/customer/warranty-claims", data).then((res) => res.data),
};

// React Query Hooks
export const useCustomerDashboard = () => {
  return useQuery({
    queryKey: ["customer", "dashboard"],
    queryFn: () => customerApi.getDashboard().then((d) => d.data),
  });
};

export const useCustomerTickets = () => {
  return useQuery({
    queryKey: ["customer", "tickets"],
    queryFn: () => customerApi.getTickets().then((d) => d.data),
  });
};

export const useCreateCustomerTicket = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: customerApi.createTicket,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["customer", "tickets"] });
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
    }) => customerApi.replyTicket(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["customer", "tickets"] });
    },
  });
};

export const useWarrantyClaims = () => {
  return useQuery({
    queryKey: ["customer", "warrantyClaims"],
    queryFn: () => customerApi.getWarrantyClaims().then((d) => d.data),
  });
};

export const useCreateWarrantyClaim = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: customerApi.createWarrantyClaim,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["customer", "warrantyClaims"],
      });
    },
  });
};
