import { api } from "./core";

export const invitationsApi = {
  list: () => api.get("/invitations"),
  create: (data: { email: string; role: string }) =>
    api.post("/invitations", data),
  resend: (id: string) => api.post(`/invitations/${id}/resend`),
  remove: (id: string) => api.delete(`/invitations/${id}`),
};
