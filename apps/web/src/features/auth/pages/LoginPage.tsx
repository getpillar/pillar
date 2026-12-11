import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { Loader2, ArrowRight, ShieldCheck } from "lucide-react";
import { authApi, ssoApi, buildSsoRedirectUrl } from "@/lib/api";
import { useAuthStore } from "@/features/auth";

interface LoginForm {
  email: string;
  password: string;
}

export function LoginPage() {
  const navigate = useNavigate();
  const { setAuth } = useAuthStore();
  const [error, setError] = useState("");
  const [ssoMode, setSsoMode] = useState(false);
  const [ssoIdentifier, setSsoIdentifier] = useState("");
  const [ssoPending, setSsoPending] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginForm>();

  const loginMutation = useMutation({
    mutationFn: (data: LoginForm) => authApi.login(data.email, data.password),
    onSuccess: (response) => {
      const { user, tokens } = response.data.data;
      const tenantId = user.memberships?.[0]?.tenantId;
      setAuth(user, tokens, tenantId);
      navigate("/dashboard");
    },
    onError: (error: unknown) => {
      const msg = (
        error as { response?: { data?: { error?: { message?: string } } } }
      )?.response?.data?.error?.message;
      setError(msg || "Login failed");
    },
  });

  const onSubmit = (data: LoginForm) => {
    setError("");
    loginMutation.mutate(data);
  };

  const handleSsoDiscover = async () => {
    const value = ssoIdentifier.trim().toLowerCase();
    if (!value) {
      setError("Enter your work email or organization workspace slug.");
      return;
    }
    setError("");
    setSsoPending(true);
    try {
      const res = await ssoApi.discover(
        value.includes("@") ? { email: value } : { slug: value },
      );
      const discovery = res.data.data;
      if (!discovery.found || !discovery.provider) {
        setError(
          "No verified Enterprise SSO provider is enabled for that email domain or workspace.",
        );
        return;
      }
      window.location.assign(buildSsoRedirectUrl(discovery.provider.loginPath));
    } catch {
      setError(
        "Unable to verify Enterprise SSO configuration. Please try again.",
      );
    } finally {
      setSsoPending(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-[#0A0A0A]">
      {/* Left Panel - Architectural Imagery */}
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden">
        {/* Background Image */}
        <img
          src="https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?w=1200&q=80"
          alt="Architectural interior"
          className="absolute inset-0 w-full h-full object-cover grayscale-[60%]"
        />

        {/* Gradient Overlays */}
        <div className="absolute inset-0 bg-gradient-to-r from-transparent to-[#0A0A0A]" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0A0A0A]/80 via-transparent to-[#0A0A0A]/40" />

        {/* Content Overlay */}
        <div className="relative z-10 flex flex-col justify-end p-16">
          <div className="max-w-md">
            <p className="text-xs tracking-[0.3em] text-[#A68B5B] mb-4 uppercase">
              Private Access
            </p>
            <h2 className="text-4xl font-medium text-white leading-tight tracking-tight mb-6">
              Where Vision
              <br />
              Becomes Structure
            </h2>
            <div className="w-16 h-px bg-[#A68B5B]" />
          </div>
        </div>
      </div>

      {/* Right Panel - The Vault Form */}
      <div className="w-full lg:w-1/2 flex items-center justify-center p-8 lg:p-16">
        <div className="w-full max-w-md">
          {/* Logo & Header */}
          <div className="mb-16">
            <div className="flex items-center gap-4 mb-12">
              <img
                src="/logo-dark.png"
                alt="Pillar Logo"
                className="h-12 w-auto"
              />
              <span className="text-white font-medium tracking-tight text-xl">
                Pillar
              </span>
            </div>

            <h1 className="text-3xl md:text-4xl font-medium text-white tracking-tight mb-4">
              Enter the Residence
            </h1>
            <p className="text-[#94A3B8] text-sm tracking-wide">
              Access your private construction intelligence portal
            </p>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-8">
            {error && (
              <div
                role="alert"
                className="p-4 border border-red-500/30 bg-red-500/10 text-red-300 text-sm"
              >
                {error}
              </div>
            )}

            {/* Email Field */}
            <div className="group">
              <label
                htmlFor="email"
                className="block text-xs tracking-[0.2em] text-[#94A3B8] uppercase mb-4"
              >
                Email Address
              </label>
              <div className="relative">
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  aria-invalid={Boolean(errors.email)}
                  {...register("email", { required: "Email is required" })}
                  className="w-full bg-transparent border-0 border-b border-[#4A5568] text-white text-lg py-3 px-0 placeholder-[#94A3B8] focus:outline-none focus:border-[#A68B5B] transition-colors duration-500"
                  placeholder="investor@example.com"
                />
                <div className="absolute bottom-0 left-0 w-0 h-px bg-[#A68B5B] group-focus-within:w-full transition-all duration-500" />
              </div>
              {errors.email && (
                <p className="mt-2 text-xs text-red-400">
                  {errors.email.message}
                </p>
              )}
            </div>

            {/* Password Field */}
            <div className="group">
              <div className="flex items-center justify-between mb-4">
                <label
                  htmlFor="password"
                  className="block text-xs tracking-[0.2em] text-[#94A3B8] uppercase"
                >
                  Passphrase
                </label>
                <Link
                  to="/forgot-password"
                  className="text-xs text-[#A68B5B] hover:text-white transition-colors duration-300"
                >
                  Forgot passphrase?
                </Link>
              </div>
              <div className="relative">
                <input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  aria-invalid={Boolean(errors.password)}
                  {...register("password", {
                    required: "Password is required",
                  })}
                  className="w-full bg-transparent border-0 border-b border-[#4A5568] text-white text-lg py-3 px-0 placeholder-[#94A3B8] focus:outline-none focus:border-[#A68B5B] transition-colors duration-500"
                  placeholder="••••••••••••"
                />
                <div className="absolute bottom-0 left-0 w-0 h-px bg-[#A68B5B] group-focus-within:w-full transition-all duration-500" />
              </div>
              {errors.password && (
                <p className="mt-2 text-xs text-red-400">
                  {errors.password.message}
                </p>
              )}
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={loginMutation.isPending}
              className="w-full mt-8 py-4 bg-transparent border border-[#A68B5B] text-[#A68B5B] text-sm font-medium tracking-[0.15em] uppercase hover:bg-[#A68B5B] hover:text-[#0A0A0A] transition-all duration-500 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-3 group"
            >
              {loginMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Authenticating...</span>
                </>
              ) : (
                <>
                  <span>Enter</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform duration-300" />
                </>
              )}
            </button>
          </form>

          {/* Footer Link & Enterprise SSO Discovery */}
          <div className="mt-10 pt-8 border-t border-[#1A1A1A] space-y-6">
            {ssoMode ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="sso-identifier"
                    className="block text-xs tracking-[0.2em] text-[#94A3B8] uppercase"
                  >
                    Work Email or Organization Slug
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setSsoMode(false);
                      setError("");
                    }}
                    className="text-xs text-[#94A3B8] hover:text-white transition-colors"
                  >
                    Use passphrase
                  </button>
                </div>
                <input
                  id="sso-identifier"
                  type="text"
                  value={ssoIdentifier}
                  onChange={(e) => setSsoIdentifier(e.target.value)}
                  placeholder="name@acme-builders.com or acme-builders"
                  className="w-full bg-transparent border-0 border-b border-[#4A5568] text-white text-base py-2.5 px-0 placeholder-[#94A3B8] focus:outline-none focus:border-[#A68B5B] transition-colors"
                />
                <button
                  type="button"
                  disabled={ssoPending}
                  onClick={handleSsoDiscover}
                  className="w-full py-3 bg-[#A68B5B]/10 border border-[#A68B5B]/60 text-[#A68B5B] text-xs font-medium tracking-[0.15em] uppercase hover:bg-[#A68B5B] hover:text-[#0A0A0A] transition-all duration-300 disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {ssoPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Locating Identity Provider...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="h-4 w-4" />
                      <span>Continue with Enterprise SSO</span>
                    </>
                  )}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSsoMode(true);
                  setError("");
                }}
                className="w-full py-3 border border-[#2D3748] text-[#CBD5E1] text-xs tracking-[0.15em] uppercase hover:border-[#A68B5B] hover:text-[#A68B5B] transition-colors flex items-center justify-center gap-2"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>Sign in with Enterprise SSO</span>
              </button>
            )}

            <p className="text-sm text-[#94A3B8]">
              New to Pillar?{" "}
              <Link
                to="/register"
                className="text-[#A68B5B] hover:text-white transition-colors duration-300"
              >
                Request Access
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
