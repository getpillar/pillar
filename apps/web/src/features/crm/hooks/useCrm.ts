import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { crmApi } from "@/lib/api/crm.api";
import { toast } from "sonner";
import type {
  CreateLeadInput,
  UpdateLeadInput,
  CreateBookingInput,
  CreateLeadActivityInput,
  Lead,
  LeadFilterQuery,
  PaginatedLeadsResponse,
} from "@pillar/shared";

type LeadWithActivities = Lead & {
  activities?: {
    id: string;
    type: string;
    summary: string;
    createdAt: Date | string;
    createdBy?: { firstName: string; lastName: string };
  }[];
};

export const useLeads = (filters?: LeadFilterQuery) => {
  return useQuery({
    queryKey: ["leads", filters],
    queryFn: () =>
      crmApi.getLeads(filters).then((res) => {
        const payload = (res as { data: Lead[] | PaginatedLeadsResponse }).data;
        if (Array.isArray(payload)) {
          return {
            items: payload,
            pagination: {
              page: 1,
              limit: payload.length,
              total: payload.length,
              totalPages: 1,
            },
          };
        }
        return payload;
      }),
  });
};

export const useLead = (id: string) => {
  return useQuery({
    queryKey: ["leads", id],
    queryFn: () =>
      crmApi
        .getLead(id)
        .then((res) => (res as { data: LeadWithActivities }).data),
    enabled: !!id,
  });
};

export const useCreateLead = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateLeadInput) => crmApi.createLead(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["leads"] });
      toast.success("Lead created successfully");
    },
    onError: () => toast.error("Failed to create lead"),
  });
};

export const useUpdateLead = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateLeadInput }) =>
      crmApi.updateLead(id, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["leads"] });
      queryClient.invalidateQueries({ queryKey: ["leads", variables.id] });
      toast.success("Lead updated successfully");
    },
    onError: () => toast.error("Failed to update lead"),
  });
};

export const useCreateLeadActivity = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      leadId,
      data,
    }: {
      leadId: string;
      data: CreateLeadActivityInput;
    }) => crmApi.createActivity(leadId, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["leads", variables.leadId] });
      toast.success("Activity logged");
    },
    onError: () => toast.error("Failed to log activity"),
  });
};

export const useCreateBooking = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateBookingInput) => crmApi.createBooking(data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["leads"] });
      queryClient.invalidateQueries({ queryKey: ["leads", variables.leadId] });
      // Invalidate property hierarchy if needed, since unit status changes
      queryClient.invalidateQueries({ queryKey: ["properties"] });
      toast.success("Booking completed successfully");
    },
    onError: () => toast.error("Failed to create booking"),
  });
};
