import { api } from "@/lib/api/core";

export const invitationsApi = {
  list: () => api.get("/invitations"),
  create: (data: { email: string; role: string }) =>
    api.post("/invitations", data),
  resend: (id: string) => api.post(`/invitations/${id}/resend`),
  remove: (id: string) => api.delete(`/invitations/${id}`),
};

export const membersApi = {
  list: () => api.get("/members"),
  update: (id: string, data: { role?: string; permissions?: string[] }) =>
    api.patch(`/members/${id}`, data),
  remove: (id: string) => api.delete(`/members/${id}`),
};
