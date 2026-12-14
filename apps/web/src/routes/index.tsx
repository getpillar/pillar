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

function isTransientAuthError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const status = (error as { response?: { status?: number } }).response?.status;
  return status === 429 || (typeof status === "number" && status >= 500);
}

function resolveAuthRetryDelayMs(error: unknown): number {
  const headers = (
    error as { response?: { headers?: Record<string, unknown> } }
  )?.response?.headers;
  const retryAfterRaw = headers?.["retry-after"] ?? headers?.["Retry-After"];
  const retryAfterSec =
    typeof retryAfterRaw === "string" || typeof retryAfterRaw === "number"
      ? Number(retryAfterRaw)
      : NaN;
  if (Number.isFinite(retryAfterSec) && retryAfterSec > 0) {
    return Math.min(Math.max(retryAfterSec * 1000, 250), 3000);
  }
  return 750;
}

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
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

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
      // preserving active workspace via X-Tenant-ID. Retry once on transient 429/5xx.
      const attemptRefresh = (allowRetry: boolean) => {
        refreshAuthToken(currentTenantId).catch((error) => {
          if (cancelled) return;
          if (allowRetry && isTransientAuthError(error)) {
            retryTimer = setTimeout(
              () => attemptRefresh(false),
              resolveAuthRetryDelayMs(error),
            );
            return;
          }
          logout();
        });
      };
      attemptRefresh(true);

      return () => {
        cancelled = true;
        if (retryTimer !== null) clearTimeout(retryTimer);
      };
    }

    const attemptProfileLoad = (allowRetry: boolean) => {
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
        .catch((error) => {
          if (cancelled) return;
          if (allowRetry && isTransientAuthError(error)) {
            retryTimer = setTimeout(
              () => attemptProfileLoad(false),
              resolveAuthRetryDelayMs(error),
            );
            return;
          }
          logout();
        });
    };
    attemptProfileLoad(true);

    return () => {
      cancelled = true;
      if (retryTimer !== null) clearTimeout(retryTimer);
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
