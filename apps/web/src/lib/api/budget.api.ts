import { api } from "@/lib/api/core";

// Expense API
export const expenseApi = {
  list: (params?: Record<string, string>) => api.get("/expenses", { params }),
  get: (id: string) => api.get(`/expenses/${id}`),
  create: (data: Record<string, unknown>) => api.post("/expenses", data),
  update: (id: string, data: Record<string, unknown>) =>
    api.patch(`/expenses/${id}`, data),
  delete: (id: string) => api.delete(`/expenses/${id}`),
  approve: (id: string) => api.post(`/expenses/${id}/approve`),
  reject: (id: string) => api.post(`/expenses/${id}/reject`),
  uploadReceipt: (id: string, file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    return api.post(`/expenses/${id}/receipt`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
  },
};

export const budgetApi = {
  getBurndown: (projectId: string) =>
    api.get(`/budget/projects/${projectId}/burndown`),
  bulkCreate: (data: Record<string, unknown>[]) =>
    api.post("/budget/bulk-import", data),
};
