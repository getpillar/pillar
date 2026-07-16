import { api as apiClient } from "@/lib/api/core";
import type {
  CreateLeadInput,
  UpdateLeadInput,
  CreateBookingInput,
  CreateLeadActivityInput,
} from "@pillar/shared";

export const crmApi = {
  getLeads: (filters?: { status?: string; projectId?: string }) => {
    return apiClient.get("/crm/leads", { params: filters });
  },
  getLead: (id: string) => {
    return apiClient.get(`/crm/leads/${id}`);
  },
  createLead: (data: CreateLeadInput) => {
    return apiClient.post("/crm/leads", data);
  },
  updateLead: (id: string, data: UpdateLeadInput) => {
    return apiClient.patch(`/crm/leads/${id}`, data);
  },
  createActivity: (leadId: string, data: CreateLeadActivityInput) => {
    return apiClient.post(`/crm/leads/${leadId}/activities`, data);
  },
  createBooking: (data: CreateBookingInput) => {
    return apiClient.post("/crm/bookings", data);
  },
};
