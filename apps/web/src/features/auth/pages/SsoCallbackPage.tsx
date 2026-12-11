import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AlertCircle, Loader2 } from "lucide-react";
import { ssoApi } from "@/lib/api";
import { useAuthStore } from "@/features/auth";

export function SsoCallbackPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { setAuth } = useAuthStore();
  const [error, setError] = useState<string | null>(null);
  const attemptedRef = useRef(false);

  const code = searchParams.get("code");
  const providerError = searchParams.get("error");

  useEffect(() => {
    if (attemptedRef.current) return;
    attemptedRef.current = true;

    if (providerError) {
      setError(`Identity provider returned an error: ${providerError}`);
      return;
    }

    if (!code) {
      setError("Missing one-time SSO authorization code in callback URL.");
      return;
    }

    let cancelled = false;
    ssoApi
      .exchange(code)
      .then((response) => {
        if (cancelled) return;
        const { user, tokens } = response.data.data;
        const tenantId = user.memberships?.[0]?.tenantId;
        setAuth(user, tokens, tenantId);
        navigate("/dashboard", { replace: true });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg = (
          err as { response?: { data?: { error?: { message?: string } } } }
        )?.response?.data?.error?.message;
        setError(msg || "Unable to complete Enterprise SSO sign-in.");
      });

    return () => {
      cancelled = true;
    };
  }, [code, navigate, providerError, setAuth]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#0A0A0A] px-6">
      <div className="w-full max-w-md border border-[#1E293B] bg-[#111111] p-8 text-center">
        {error ? (
          <div role="alert" className="space-y-4">
            <AlertCircle className="w-8 h-8 text-red-400 mx-auto" />
            <h1 className="text-lg font-medium text-white">
              Enterprise SSO Sign-In Failed
            </h1>
            <p className="text-sm text-[#94A3B8]">{error}</p>
            <Link
              to="/login"
              className="inline-block mt-4 px-5 py-2.5 border border-[#A68B5B] text-[#A68B5B] text-xs uppercase tracking-[0.15em] hover:bg-[#A68B5B] hover:text-[#0A0A0A] transition-colors"
            >
              Return to Sign In
            </Link>
          </div>
        ) : (
          <div className="space-y-4 py-4">
            <Loader2 className="w-8 h-8 text-[#A68B5B] animate-spin mx-auto" />
            <h1 className="text-lg font-medium text-white">
              Completing Enterprise Sign-In
            </h1>
            <p className="text-sm text-[#94A3B8]">
              Verifying your organization identity assertion and establishing
              your session...
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
