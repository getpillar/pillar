import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import {
  Building2,
  ArrowRight,
  Loader2,
  LogOut,
  Mail,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { authApi } from "@/lib/api";
import { useAuthStore } from "@/features/auth";
import { LoadingSpinner } from "@/components/ui";

export function OnboardingPage() {
  const navigate = useNavigate();
  const {
    isAuthenticated,
    isLoading,
    currentTenantId,
    memberships,
    user,
    setTenantContext,
    logout,
  } = useAuthStore();

  const [orgName, setOrgName] = useState("");
  const [error, setError] = useState("");

  const createOrgMutation = useMutation({
    mutationFn: (name: string) => authApi.createOrganization(name),
    onSuccess: (response) => {
      const data = response.data.data;
      setTenantContext(data.tenantId, data.tokens, data.memberships);
      toast.success(`Organization "${data.tenant.name}" created successfully!`);
      navigate("/dashboard");
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })
          ?.response?.data?.error?.message ||
        (err instanceof Error ? err.message : "Failed to create organization");
      setError(msg);
      toast.error(msg);
    },
  });

  if (isLoading) {
    return <LoadingSpinner />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (currentTenantId && memberships.length > 0) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const trimmed = orgName.trim();
    if (!trimmed) {
      setError("Please enter an organization name.");
      return;
    }
    if (trimmed.length < 2) {
      setError("Organization name must be at least 2 characters.");
      return;
    }
    createOrgMutation.mutate(trimmed);
  };

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-[#E1E1E1] flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        {/* Brand Icon & Heading */}
        <div className="flex justify-center">
          <div className="w-12 h-12 rounded-xl bg-[#A68B5B]/10 border border-[#A68B5B]/30 flex items-center justify-center">
            <Building2 className="w-6 h-6 text-[#A68B5B]" />
          </div>
        </div>

        <h2 className="mt-4 text-center text-2xl font-bold tracking-tight text-white">
          Welcome to Pillar
        </h2>
        <p className="mt-1.5 text-center text-sm text-[#718096]">
          Set up your organization to start managing real estate and
          construction projects.
        </p>

        {/* User identification bar */}
        <div className="mt-6 flex items-center justify-between bg-[#111111] border border-[#1A1A1A] rounded-lg px-4 py-2.5 text-xs text-[#718096]">
          <span className="truncate mr-2">
            Signed in as{" "}
            <strong className="text-white font-medium">{user?.email}</strong>
          </span>
          <button
            type="button"
            onClick={async () => {
              try {
                await authApi.logout?.();
              } catch {
                // Proceed with local logout even if server revocation fails
              }
              logout();
            }}
            className="text-red-400 hover:text-red-300 font-medium flex items-center gap-1 transition-colors flex-shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-[#111111] border border-[#1A1A1A] py-8 px-6 shadow-2xl rounded-xl sm:px-10 space-y-6">
          {error && (
            <div className="p-3 bg-red-950/30 border border-red-900/50 rounded-lg text-xs text-red-400">
              {error}
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="orgName"
                className="block text-xs font-semibold text-white uppercase tracking-wider mb-2"
              >
                Organization / Company Name
              </label>
              <input
                id="orgName"
                type="text"
                autoComplete="organization"
                value={orgName}
                onChange={(e) => {
                  setOrgName(e.target.value);
                  if (error) setError("");
                }}
                placeholder="e.g. Acme Construction LLC"
                disabled={createOrgMutation.isPending}
                className="w-full bg-[#0A0A0A] border border-[#222222] focus:border-[#A68B5B] focus:ring-1 focus:ring-[#A68B5B] text-white rounded-lg px-4 py-2.5 text-sm placeholder-[#555555] transition-all outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={createOrgMutation.isPending || !orgName.trim()}
              className="w-full bg-[#A68B5B] hover:bg-[#8E7548] text-[#0A0A0A] font-semibold py-2.5 rounded-lg text-sm flex items-center justify-center gap-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-md"
            >
              {createOrgMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Creating Organization...
                </>
              ) : (
                <>
                  Create Organization & Continue
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Features checkmarks */}
          <div className="pt-4 border-t border-[#1A1A1A] space-y-2 text-xs text-[#718096]">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#A68B5B]" />
              <span>
                Full project management & real-time financial tracking
              </span>
            </div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#A68B5B]" />
              <span>Invite team members, subcontractors, and clients</span>
            </div>
          </div>
        </div>

        {/* Invited to an existing org note */}
        <div className="mt-6 bg-[#111111]/60 border border-[#1A1A1A] rounded-xl p-4 flex items-start gap-3 text-xs text-[#718096]">
          <Mail className="w-4 h-4 text-[#A68B5B] mt-0.5 flex-shrink-0" />
          <div>
            <span className="font-medium text-white block mb-0.5">
              Looking to join an existing company?
            </span>
            Ask your organization administrator to invite{" "}
            <span className="text-[#A68B5B]">{user?.email}</span>. Once invited,
            use the link sent to your email to join the workspace.
          </div>
        </div>
      </div>
    </div>
  );
}
