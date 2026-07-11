import { api } from "@/lib/api/core";

// Inspection API
export const inspectionApi = {
  listByProject: (projectId: string, params?: Record<string, string>) =>
    api.get(`/inspections/projects/${projectId}`, { params }),
  get: (id: string) => api.get(`/inspections/${id}`),
  create: (data: Record<string, unknown>) => api.post("/inspections", data),
  update: (id: string, data: Record<string, unknown>) =>
    api.patch(`/inspections/${id}`, data),
  complete: (id: string, data: Record<string, unknown>) =>
    api.post(`/inspections/${id}/complete`, data),
  delete: (id: string) => api.delete(`/inspections/${id}`),
};

// Punch List API
export const punchListApi = {
  listByProject: (projectId: string, params?: Record<string, string>) =>
    api.get(`/punch-list/projects/${projectId}`, { params }),
  get: (id: string) => api.get(`/punch-list/${id}`),
  create: (data: Record<string, unknown>) => api.post("/punch-list", data),
  update: (id: string, data: Record<string, unknown>) =>
    api.patch(`/punch-list/${id}`, data),
  resolve: (id: string, data: { resolution: string }) =>
    api.post(`/punch-list/${id}/resolve`, data),
  verify: (id: string) => api.post(`/punch-list/${id}/verify`),
  delete: (id: string) => api.delete(`/punch-list/${id}`),
};

// Safety Incident API
export const safetyIncidentApi = {
  list: (params?: Record<string, string>) =>
    api.get("/safety-incidents", { params }),
  listByProject: (projectId: string, params?: Record<string, string>) =>
    api.get(`/safety-incidents/projects/${projectId}`, { params }),
  get: (id: string) => api.get(`/safety-incidents/${id}`),
  create: (data: Record<string, unknown>) =>
    api.post("/safety-incidents", data),
  update: (id: string, data: Record<string, unknown>) =>
    api.patch(`/safety-incidents/${id}`, data),
  investigate: (id: string) => api.post(`/safety-incidents/${id}/investigate`),
  resolve: (id: string, data: Record<string, unknown>) =>
    api.post(`/safety-incidents/${id}/resolve`, data),
  delete: (id: string) => api.delete(`/safety-incidents/${id}`),
};

// Utility Locate API
export const utilityLocateApi = {
  listByProject: (projectId: string) =>
    api.get(`/utility-locates/projects/${projectId}`),
  get: (id: string) => api.get(`/utility-locates/${id}`),
  create: (data: Record<string, unknown>) => api.post("/utility-locates", data),
  update: (id: string, data: Record<string, unknown>) =>
    api.patch(`/utility-locates/${id}`, data),
  delete: (id: string) => api.delete(`/utility-locates/${id}`),
};

// Site Logistics API
export const siteLogisticsApi = {
  listByProject: (projectId: string) =>
    api.get(`/site-logistics/projects/${projectId}`),
  get: (id: string) => api.get(`/site-logistics/${id}`),
  create: (data: Record<string, unknown>) => api.post("/site-logistics", data),
  update: (id: string, data: Record<string, unknown>) =>
    api.patch(`/site-logistics/${id}`, data),
  delete: (id: string) => api.delete(`/site-logistics/${id}`),
};

// Resource Booking API
export const resourceBookingApi = {
  listByProject: (projectId: string) =>
    api.get(`/resource-bookings/projects/${projectId}`),
  create: (data: Record<string, unknown>) =>
    api.post("/resource-bookings", data),
  update: (id: string, data: Record<string, unknown>) =>
    api.patch(`/resource-bookings/${id}`, data),
  delete: (id: string) => api.delete(`/resource-bookings/${id}`),
};

// Tool Crib & Key Management API
export const toolCribApi = {
  listByProject: (projectId: string) =>
    api.get(`/tool-crib/projects/${projectId}`),
  get: (id: string) => api.get(`/tool-crib/${id}`),
  create: (data: Record<string, unknown>) => api.post("/tool-crib", data),
  update: (id: string, data: Record<string, unknown>) =>
    api.patch(`/tool-crib/${id}`, data),
  delete: (id: string) => api.delete(`/tool-crib/${id}`),
  checkout: (id: string, data: Record<string, unknown>) =>
    api.post(`/tool-crib/${id}/checkout`, data),
  returnItem: (id: string, data: Record<string, unknown>) =>
    api.post(`/tool-crib/${id}/return`, data),
  history: (id: string) => api.get(`/tool-crib/${id}/history`),
};

// Waste Management & Dumpster Tracking API
export const wasteManagementApi = {
  listByProject: (projectId: string) =>
    api.get(`/waste-management/projects/${projectId}`),
  summary: (projectId: string) =>
    api.get(`/waste-management/projects/${projectId}/summary`),
  get: (id: string) => api.get(`/waste-management/${id}`),
  create: (data: Record<string, unknown>) =>
    api.post("/waste-management", data),
  update: (id: string, data: Record<string, unknown>) =>
    api.patch(`/waste-management/${id}`, data),
  delete: (id: string) => api.delete(`/waste-management/${id}`),
};

// FIP Checklist API
export const fipChecklistApi = {
  listByProject: (
    projectId: string,
    params?: { status?: string; trade?: string },
  ) => {
    return api.get(`/fip-checklists/projects/${projectId}`, { params });
  },
  summary: (projectId: string) => {
    return api.get(`/fip-checklists/projects/${projectId}/summary`);
  },
  get: (id: string) => {
    return api.get(`/fip-checklists/${id}`);
  },
  create: (data: Record<string, unknown>) => {
    return api.post("/fip-checklists", data);
  },
  update: (id: string, data: Record<string, unknown>) => {
    return api.patch(`/fip-checklists/${id}`, data);
  },
  updateItem: (
    checklistId: string,
    itemId: string,
    data: Record<string, unknown>,
  ) => {
    return api.patch(`/fip-checklists/${checklistId}/items/${itemId}`, data);
  },
  complete: (id: string) => {
    return api.post(`/fip-checklists/${id}/complete`);
  },
  delete: (id: string) => {
    return api.delete(`/fip-checklists/${id}`);
  },
};
