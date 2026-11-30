import { type ReactNode, useEffect } from "react";
import { Navigate, useLocation, Outlet } from "react-router-dom";
import {
  useCustomerAuthStore,
  isTokenExpired,
} from "@/features/portals/customer/stores/customerAuth.store";
import { LoadingSpinner } from "@/components/ui";

export interface CustomerProtectedRouteProps {
  children?: ReactNode;
}

export function CustomerProtectedRoute({
  children,
}: CustomerProtectedRouteProps) {
  const location = useLocation();
  const { isAuthenticated, isLoading, token, logout } = useCustomerAuthStore();

  const isExpired = !!token && isTokenExpired(token);

  useEffect(() => {
    if (isExpired) {
      logout();
    }
  }, [isExpired, logout]);

  if (isLoading) {
    return <LoadingSpinner />;
  }

  if (!isAuthenticated || !token || isExpired) {
    return <Navigate to="/customer/login" state={{ from: location }} replace />;
  }

  return children ? <>{children}</> : <Outlet />;
}
