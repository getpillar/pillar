import { Suspense, useEffect, lazy } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { useAuthStore } from "@/features/auth";
import { authApi } from "@/lib/api";
import { refreshAuthToken } from "@/lib/api/core";
import { LoadingSpinner } from "@/components/ui";
import { PublicRoutes } from "@/routes/public.routes";
import { ProtectedRoutes } from "@/routes/protected.routes";
import { CustomerRoutes } from "@/routes/domain/customer.routes";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Toaster } from "sonner";
import type { AuthUser } from "@pillar/shared";

const OnboardingPage = lazy(() =>
  import("@/features/auth/pages/OnboardingPage").then((m) => ({
    default: m.OnboardingPage,
  })),
);

export function AuthBootstrap() {
  const {
    accessToken,
    hasSession,
    user,
    currentTenantId,
    restoreAuth,
    setLoading,
    logout,
  } = useAuthStore();

  useEffect(() => {
    let cancelled = false;

    if (accessToken && user) {
      setLoading(false);
      return () => {
        cancelled = true;
      };
    }

    if (!accessToken && !hasSession) {
      setLoading(false);
      return () => {
        cancelled = true;
      };
    }

    setLoading(true);

    if (!accessToken && hasSession) {
      // Silently restore in-memory access token from HttpOnly refresh cookie,
      // preserving active workspace via X-Tenant-ID.
      refreshAuthToken(currentTenantId).catch(() => {
        if (cancelled) return;
        logout();
      });

      return () => {
        cancelled = true;
      };
    }

    authApi
      .me()
      .then((response: { data: { data: AuthUser } }) => {
        if (cancelled) return;

        const profile = response.data.data;
        const tenantId =
          profile.memberships?.find(
            (m: { tenantId: string }) => m.tenantId === currentTenantId,
          )?.tenantId ??
          profile.memberships?.[0]?.tenantId ??
          null;
        restoreAuth(profile, tenantId);
      })
      .catch(() => {
        if (cancelled) return;
        logout();
      });

    return () => {
      cancelled = true;
    };
  }, [
    accessToken,
    hasSession,
    currentTenantId,
    logout,
    restoreAuth,
    setLoading,
    user,
  ]);

  return null;
}

export function AppRoutes() {
  return (
    <ErrorBoundary>
      <AuthBootstrap />
      <Suspense fallback={<LoadingSpinner />}>
        <Routes>
          {PublicRoutes}
          <Route path="/onboarding" element={<OnboardingPage />} />
          {ProtectedRoutes}
          {CustomerRoutes}
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </Suspense>
      <Toaster theme="dark" position="bottom-right" />
    </ErrorBoundary>
  );
}
