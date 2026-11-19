import { api } from "@/lib/api/core";
import { useAuthStore } from "@/features/auth";
import {
  PaymentApplication,
  CreatePaymentApplication,
  UpdatePaymentApplicationStatus,
  PayPaymentApplication,
} from "@pillar/shared";

export const PaymentApplicationAPI = {
  getForProject: async (
    projectId: string,
    options?: { page?: number; limit?: number },
  ) => {
    const params = new URLSearchParams();
    if (options?.page) params.set("page", String(options.page));
    if (options?.limit) params.set("limit", String(options.limit));
    const qs = params.toString() ? `?${params.toString()}` : "";
    return api.get<{
      success: boolean;
      data: PaymentApplication[];
      pagination?: {
        total: number;
        page: number;
        limit: number;
        totalPages: number;
      };
    }>(`/finance/payment-applications/projects/${projectId}${qs}`);
  },

  seedNext: async (projectId: string, subcontractorId?: string) => {
    const params = subcontractorId ? `?subcontractorId=${subcontractorId}` : "";
    return api.get<CreatePaymentApplication>(
      `/finance/payment-applications/projects/${projectId}/next${params}`,
    );
  },

  getById: async (id: string) => {
    return api.get<PaymentApplication>(`/finance/payment-applications/${id}`);
  },

  create: async (data: CreatePaymentApplication) => {
    return api.post<PaymentApplication>(`/finance/payment-applications`, data);
  },

  updateStatus: async (id: string, data: UpdatePaymentApplicationStatus) => {
    return api.put<PaymentApplication>(
      `/finance/payment-applications/${id}/status`,
      data,
    );
  },

  pay: async (id: string, data: PayPaymentApplication) => {
    return api.post<PaymentApplication>(
      `/finance/payment-applications/${id}/pay`,
      data,
    );
  },

  downloadPdf: async (id: string) => {
    // Generate URL or fetch blob directly
    const response = await fetch(
      `${import.meta.env.VITE_API_URL || ""}/api/v1/finance/payment-applications/${id}/pdf`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${useAuthStore.getState().accessToken}`,
        },
      },
    );

    if (!response.ok) {
      throw new Error("Failed to generate PDF");
    }

    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Payment_Application_${id}.pdf`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  },
};
