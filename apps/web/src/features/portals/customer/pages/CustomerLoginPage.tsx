import { useState, useEffect } from "react";
import {
  useNavigate,
  useLocation,
  useSearchParams,
  Link,
} from "react-router-dom";
import { useForm } from "react-hook-form";
import {
  Building2,
  Loader2,
  Lock,
  Mail,
  Building,
  ArrowRight,
  AlertCircle,
} from "lucide-react";
import { customerAuthApi } from "@/lib/api/portals.api";
import {
  useCustomerAuthStore,
  isTokenExpired,
} from "@/features/portals/customer/stores/customerAuth.store";

interface CustomerLoginForm {
  tenantId: string;
  email: string;
  password: string;
}

export function CustomerLoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { isAuthenticated, token, setCustomerAuth } = useCustomerAuthStore();

  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // If already authenticated with valid token, redirect to customer dashboard
  useEffect(() => {
    if (isAuthenticated && token && !isTokenExpired(token)) {
      const from =
        (location.state as { from?: { pathname: string } })?.from?.pathname ||
        "/customer";
      navigate(from, { replace: true });
    }
  }, [isAuthenticated, token, navigate, location.state]);

  const prefilledTenant =
    searchParams.get("tenantId") || searchParams.get("tenant") || "";

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<CustomerLoginForm>({
    defaultValues: {
      tenantId: prefilledTenant,
      email: "",
      password: "",
    },
  });

  const onSubmit = async (data: CustomerLoginForm) => {
    setError(null);
    setIsSubmitting(true);

    try {
      const response = await customerAuthApi.login({
        tenantId: data.tenantId.trim(),
        email: data.email.trim(),
        password: data.password,
      });

      const { token: customerToken, customer } = response.data.data;
      setCustomerAuth(customer, customerToken, data.tenantId.trim());

      const from =
        (location.state as { from?: { pathname: string } })?.from?.pathname ||
        "/customer";
      navigate(from, { replace: true });
    } catch (err: unknown) {
      const apiError = (
        err as {
          response?: {
            data?: { error?: { message?: string }; message?: string };
          };
        }
      )?.response?.data;
      const message =
        apiError?.error?.message ||
        apiError?.message ||
        "Authentication failed. Please verify your organization ID, email, and password.";
      setError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-center items-center bg-slate-50 px-4 py-12 dark:bg-slate-950 sm:px-6 lg:px-8">
      {/* Container */}
      <div className="w-full max-w-md space-y-8">
        {/* Header */}
        <div className="text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-600 shadow-lg shadow-blue-500/30">
            <Building2 className="h-7 w-7 text-white" />
          </div>
          <h2 className="mt-6 text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Customer Portal
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Sign in to track construction milestones, warranties, and support
          </p>
        </div>

        {/* Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-xl shadow-slate-200/50 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none">
          {error && (
            <div
              role="alert"
              className="mb-6 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/50 dark:text-red-300"
            >
              <AlertCircle className="h-5 w-5 shrink-0 text-red-500" />
              <div className="flex-1">{error}</div>
            </div>
          )}

          <form className="space-y-5" onSubmit={handleSubmit(onSubmit)}>
            {/* Tenant ID */}
            <div>
              <label
                htmlFor="tenantId"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300"
              >
                Organization / Tenant ID
              </label>
              <div className="relative mt-1.5">
                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5">
                  <Building className="h-4 w-4 text-slate-400" />
                </div>
                <input
                  id="tenantId"
                  type="text"
                  placeholder="e.g. acme-builders or tenant UUID"
                  className="block w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2.5 pr-3.5 pl-10 text-sm text-slate-900 placeholder-slate-400 transition-colors focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-800 dark:bg-slate-950 dark:text-white dark:focus:bg-slate-900"
                  {...register("tenantId", {
                    required: "Organization or Tenant ID is required",
                  })}
                />
              </div>
              {errors.tenantId && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                  {errors.tenantId.message}
                </p>
              )}
            </div>

            {/* Email */}
            <div>
              <label
                htmlFor="email"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300"
              >
                Email Address
              </label>
              <div className="relative mt-1.5">
                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5">
                  <Mail className="h-4 w-4 text-slate-400" />
                </div>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="name@example.com"
                  className="block w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2.5 pr-3.5 pl-10 text-sm text-slate-900 placeholder-slate-400 transition-colors focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-800 dark:bg-slate-950 dark:text-white dark:focus:bg-slate-900"
                  {...register("email", {
                    required: "Email is required",
                    pattern: {
                      value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
                      message: "Invalid email address format",
                    },
                  })}
                />
              </div>
              {errors.email && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                  {errors.email.message}
                </p>
              )}
            </div>

            {/* Password */}
            <div>
              <label
                htmlFor="password"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300"
              >
                Password
              </label>
              <div className="relative mt-1.5">
                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5">
                  <Lock className="h-4 w-4 text-slate-400" />
                </div>
                <input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="••••••••"
                  className="block w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2.5 pr-3.5 pl-10 text-sm text-slate-900 placeholder-slate-400 transition-colors focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-800 dark:bg-slate-950 dark:text-white dark:focus:bg-slate-900"
                  {...register("password", {
                    required: "Password is required",
                  })}
                />
              </div>
              {errors.password && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                  {errors.password.message}
                </p>
              )}
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isSubmitting}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-3 px-4 text-sm font-semibold text-white shadow-md shadow-blue-500/20 transition-all hover:bg-blue-700 hover:shadow-lg hover:shadow-blue-500/30 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-500 dark:focus:ring-offset-slate-900"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Signing In...</span>
                </>
              ) : (
                <>
                  <span>Sign In to Portal</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>

          {/* Additional Links */}
          <div className="mt-6 border-t border-slate-100 pt-6 text-center dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Contractor or Team Member?{" "}
              <Link
                to="/login"
                className="font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                Sign in to internal dashboard
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
