import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { CustomerProfile } from "@pillar/shared";

export interface CustomerUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone?: string | null;
  profilePicture?: string | null;
  tenantId?: string;
  tenantName?: string;
  tenantSlug?: string;
}

export interface CustomerAuthState {
  customer: CustomerUser | null;
  token: string | null;
  tenantId: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  setCustomerAuth: (
    customer: CustomerUser | CustomerProfile,
    token: string,
    tenantId?: string | null,
  ) => void;
  setCustomer: (customer: CustomerUser | CustomerProfile | null) => void;
  setLoading: (isLoading: boolean) => void;
  logout: () => void;
}

/** Decode JWT payload and check if token is expired */
export function isTokenExpired(token: string): boolean {
  try {
    const parts = token.split(".");
    if (parts.length < 2) return true;
    const base64Url = parts[1];
    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    const jsonPayload =
      typeof atob === "function"
        ? decodeURIComponent(
            atob(base64)
              .split("")
              .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
              .join(""),
          )
        : Buffer.from(base64, "base64").toString("utf8");
    const payload = JSON.parse(jsonPayload);
    return !payload.exp || payload.exp * 1000 < Date.now();
  } catch {
    return true;
  }
}

export const useCustomerAuthStore = create<CustomerAuthState>()(
  persist(
    (set) => ({
      customer: null,
      token: null,
      tenantId: null,
      isAuthenticated: false,
      isLoading: false,
      setCustomerAuth: (customer, token, tenantId) => {
        // Resolve tenantId from parameter, customer object, or decoded token payload
        let effectiveTenantId = tenantId || customer.tenantId || null;
        if (!effectiveTenantId && token) {
          try {
            const parts = token.split(".");
            if (parts.length >= 2) {
              const payload = JSON.parse(atob(parts[1]));
              if (payload.tenantId) effectiveTenantId = payload.tenantId;
            }
          } catch {
            // ignore malformed token payload
          }
        }

        set({
          customer: {
            id: customer.id,
            email: customer.email,
            firstName: customer.firstName,
            lastName: customer.lastName,
            phone: customer.phone,
            profilePicture: customer.profilePicture,
            tenantId: effectiveTenantId || undefined,
            tenantName: customer.tenantName,
            tenantSlug: customer.tenantSlug,
          },
          token,
          tenantId: effectiveTenantId,
          isAuthenticated: true,
          isLoading: false,
        });
      },
      setCustomer: (customer) => {
        set((state) => ({
          customer: customer
            ? {
                id: customer.id,
                email: customer.email,
                firstName: customer.firstName,
                lastName: customer.lastName,
                phone: customer.phone,
                profilePicture: customer.profilePicture,
                tenantId: customer.tenantId || state.tenantId || undefined,
                tenantName: customer.tenantName,
                tenantSlug: customer.tenantSlug,
              }
            : null,
        }));
      },
      setLoading: (isLoading) => set({ isLoading }),
      logout: () => {
        set({
          customer: null,
          token: null,
          tenantId: null,
          isAuthenticated: false,
          isLoading: false,
        });
      },
    }),
    {
      name: "pillar-customer-auth",
      storage: createJSONStorage(() =>
        typeof sessionStorage !== "undefined"
          ? sessionStorage
          : {
              getItem: () => null,
              setItem: () => {},
              removeItem: () => {},
            },
      ),
      partialize: (state) => ({
        token: state.token,
        tenantId: state.tenantId,
        customer: state.customer,
      }),
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        if (state.token && !isTokenExpired(state.token)) {
          state.isAuthenticated = true;
          state.isLoading = false;
        } else {
          state.logout();
        }
      },
    },
  ),
);
