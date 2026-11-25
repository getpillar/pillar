import { api } from "@/lib/api/core";
import type {
  ChangePasswordPayload,
  ForgotPasswordPayload,
  ResetPasswordPayload,
} from "@pillar/shared";

// Auth API
export const authApi = {
  login: (email: string, password: string) =>
    api.post("/auth/login", { email, password }),
  register: (data: {
    email: string;
    password: string;
    name: string;
    tenantName?: string;
  }) => api.post("/auth/register", data),
  createOrganization: (name: string) =>
    api.post<{
      success: boolean;
      data: {
        tenantId: string;
        tenant: { id: string; name: string; slug: string };
        tokens: { accessToken: string; expiresIn: number };
        memberships: Array<{
          tenantId: string;
          tenantName: string;
          tenantSlug?: string;
          role: string;
        }>;
      };
    }>("/auth/organization", { name }),
  me: () => api.get("/auth/me"),
  logout: () => api.post("/auth/logout"),
  switchTenant: (tenantId: string) =>
    api.post<{
      success: boolean;
      data: {
        tenantId: string;
        membership: unknown;
        tokens: { accessToken: string; expiresIn: number };
      };
    }>("/auth/switch-tenant", { tenantId }),
  changePassword: (data: ChangePasswordPayload) =>
    api.post<{ success: boolean; data: { message: string } }>(
      "/auth/change-password",
      data,
    ),
  forgotPassword: (data: ForgotPasswordPayload) =>
    api.post<{ success: boolean; data: { message: string } }>(
      "/auth/forgot-password",
      data,
    ),
  resetPassword: (data: ResetPasswordPayload) =>
    api.post<{ success: boolean; data: { message: string } }>(
      "/auth/reset-password",
      data,
    ),
};
