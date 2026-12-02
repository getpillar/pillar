import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import * as Sentry from "@sentry/react";
import type { AuthUser } from "@pillar/shared";

export interface TenantMembershipInfo {
  tenantId: string;
  tenantName: string;
  tenantSlug?: string;
  role: string;
}

export type { AuthUser as User };

interface AuthState {
  user: AuthUser | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  currentTenantId: string | null;
  memberships: TenantMembershipInfo[];
  setAuth: (
    user: AuthUser,
    tokens: { accessToken: string },
    tenantId?: string,
    memberships?: TenantMembershipInfo[],
  ) => void;
  restoreAuth: (user: AuthUser, tenantId?: string | null) => void;
  updateTokens: (tokens: { accessToken: string }) => void;
  setMemberships: (memberships: TenantMembershipInfo[]) => void;
  setTenantContext: (
    tenantId: string,
    tokens: { accessToken: string },
    memberships: TenantMembershipInfo[],
  ) => void;
  switchTenant: (tenantId: string) => Promise<void>;
  setLoading: (loading: boolean) => void;
  logout: () => void;
}

/** Decode JWT payload and check if it's expired */
function isTokenExpired(token: string): boolean {
  try {
    const payload = JSON.parse(atob(token.split(".")[1]));
    return !payload.exp || payload.exp * 1000 < Date.now();
  } catch {
    return true;
  }
}

/** Extract normalized memberships from user profile or explicit list */
function extractMemberships(
  user: AuthUser | null,
  explicitMemberships?: TenantMembershipInfo[],
): TenantMembershipInfo[] {
  if (explicitMemberships && explicitMemberships.length > 0) {
    return explicitMemberships;
  }
  if (!user || !user.memberships) {
    return [];
  }
  return user.memberships.map((m) => ({
    tenantId: m.tenantId,
    tenantName: m.tenant?.name || m.tenantName || "Organization",
    tenantSlug: m.tenant?.slug || m.tenantSlug || "",
    role: m.role || "member",
  }));
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      accessToken: null,
      isAuthenticated: false,
      isLoading: false,
      currentTenantId: null,
      memberships: [],
      setAuth: (user, tokens, tenantId, memberships) => {
        if (user) {
          Sentry.setUser({ id: user.id, email: user.email });
        }
        const resolvedMemberships = extractMemberships(user, memberships);
        let effectiveTenantId = tenantId;
        if (!effectiveTenantId && resolvedMemberships.length > 0) {
          effectiveTenantId = resolvedMemberships[0].tenantId;
        }
        if (!effectiveTenantId && tokens?.accessToken) {
          try {
            const payload = JSON.parse(atob(tokens.accessToken.split(".")[1]));
            if (payload.tenantId) effectiveTenantId = payload.tenantId;
          } catch {
            // Ignore parse errors in mock/test tokens
          }
        }
        if (effectiveTenantId) {
          Sentry.setTag("tenantId", effectiveTenantId);
        }
        set({
          user,
          accessToken: tokens.accessToken,
          isAuthenticated: true,
          isLoading: false,
          currentTenantId: effectiveTenantId || null,
          memberships: resolvedMemberships,
        });
      },
      restoreAuth: (user, tenantId) => {
        if (user) {
          Sentry.setUser({ id: user.id, email: user.email });
        }
        set((state) => {
          const resolvedMemberships =
            user?.memberships && user.memberships.length > 0
              ? extractMemberships(user)
              : state.memberships;
          const effectiveTenantId =
            tenantId !== undefined
              ? tenantId
              : state.currentTenantId ||
                resolvedMemberships[0]?.tenantId ||
                null;
          if (effectiveTenantId) {
            Sentry.setTag("tenantId", effectiveTenantId);
          }
          return {
            user,
            isAuthenticated: !!state.accessToken,
            isLoading: false,
            currentTenantId: effectiveTenantId,
            memberships: resolvedMemberships,
          };
        });
      },
      updateTokens: (tokens) =>
        set({
          accessToken: tokens.accessToken,
          isAuthenticated: true,
        }),
      setMemberships: (memberships) => set({ memberships }),
      setTenantContext: (tenantId, tokens, memberships) => {
        if (tenantId) {
          Sentry.setTag("tenantId", tenantId);
        }
        set((state) => ({
          accessToken: tokens.accessToken,
          currentTenantId: tenantId,
          memberships,
          user: state.user
            ? {
                ...state.user,
                currentTenantId: tenantId,
                memberships: memberships.map((m) => ({
                  tenantId: m.tenantId,
                  tenantName: m.tenantName,
                  tenantSlug: m.tenantSlug,
                  role: m.role,
                })),
              }
            : null,
        }));
      },
      switchTenant: async (tenantId: string) => {
        try {
          const { authApi } = await import("@/lib/api/auth.api");
          const response = await authApi.switchTenant(tenantId);
          const data = response.data?.data;

          if (data?.tokens?.accessToken && data?.tenantId) {
            Sentry.setTag("tenantId", data.tenantId);
            set({
              accessToken: data.tokens.accessToken,
              currentTenantId: data.tenantId,
            });

            // Clean navigation to dashboard to avoid cross-tenant stale project views
            if (typeof window !== "undefined" && window.location) {
              try {
                window.location.href = "/dashboard";
              } catch {
                // In headless / jsdom environments where navigation is not implemented
              }
            }
          }
        } catch (error) {
          console.error("Failed to switch tenant:", error);
          throw error;
        }
      },
      setLoading: (isLoading) => set({ isLoading }),
      logout: () => {
        Sentry.setUser(null);
        Sentry.setTag("tenantId", "");
        set({
          user: null,
          accessToken: null,
          isAuthenticated: false,
          isLoading: false,
          currentTenantId: null,
          memberships: [],
        });
      },
    }),
    {
      name: "pillar-auth",
      storage: createJSONStorage(() => sessionStorage),
      // accessToken, currentTenantId, and memberships are persisted to
      // sessionStorage so sessions survive reloads without cross-tenant pollution.
      partialize: (state) => ({
        accessToken: state.accessToken,
        currentTenantId: state.currentTenantId,
        memberships: state.memberships,
      }),
      // On hydration, validate the token is not expired
      onRehydrateStorage: () => (state) => {
        if (!state) return;

        if (state.accessToken && !isTokenExpired(state.accessToken)) {
          state.isAuthenticated = true;
          // Wait for AuthBootstrap /auth/me hydration before routing if memberships aren't cached yet
          state.isLoading = !state.user && state.memberships.length === 0;
        } else {
          state.logout();
        }
      },
    },
  ),
);
