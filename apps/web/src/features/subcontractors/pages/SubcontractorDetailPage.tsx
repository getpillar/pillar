import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Building2,
  Phone,
  Mail,
  HardHat,
  Key,
  Shield,
  Trash2,
  Copy,
  CheckCircle,
} from "lucide-react";
import { api } from "@/lib/api";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { toast } from "sonner";

export function SubcontractorDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [newAccessData, setNewAccessData] = useState<{ accessToken: string; portalUrl: string } | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["subcontractor", id],
    queryFn: () => api.get(`/subcontractors/${id}`),
    enabled: !!id,
  });

  const generatePortalAccessMutation = useMutation({
    mutationFn: () => api.post(`/subcontractors/${id}/portal-access`),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["subcontractor", id] });
      setNewAccessData(res.data.data);
      toast.success("Portal access generated successfully.");
    },
    onError: () => toast.error("Failed to generate portal access."),
  });

  const revokePortalAccessMutation = useMutation({
    mutationFn: () => api.delete(`/subcontractors/${id}/portal-access`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["subcontractor", id] });
      setNewAccessData(null);
      toast.success("Portal access revoked successfully.");
    },
    onError: () => toast.error("Failed to revoke portal access."),
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <LoadingSpinner />
      </div>
    );
  }

  if (isError || !data?.data?.data) {
    return (
      <div className="text-center py-12 text-[#4A5568]">
        Failed to load subcontractor details.
      </div>
    );
  }

  const sub = data.data.data;

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success("Copied to clipboard!");
  };

  return (
    <div className="max-w-5xl mx-auto pb-12">
      {/* Header */}
      <button
        onClick={() => navigate("/subcontractors")}
        className="flex items-center gap-2 text-xs font-medium text-[#718096] uppercase tracking-wider hover:text-[#A68B5B] transition-colors mb-6"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Subcontractors
      </button>

      <div className="flex items-start justify-between mb-8 pb-8 border-b border-[#1A1A1A]">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 bg-[#111111] border border-[#1A1A1A] flex items-center justify-center">
            <Building2 className="h-8 w-8 text-[#A68B5B]" />
          </div>
          <div>
            <h1 className="text-3xl font-medium text-white tracking-tight">
              {sub.companyName}
            </h1>
            <div className="flex items-center gap-4 mt-2 text-sm text-[#718096]">
              {sub.trade && <span>{sub.trade}</span>}
              {sub.isActive ? (
                <span className="text-[#4A9079] flex items-center gap-1">
                  <CheckCircle className="h-3 w-3" /> Active
                </span>
              ) : (
                <span className="text-[#4A5568]">Inactive</span>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="grid md:grid-cols-3 gap-8">
        {/* Left Column - Details */}
        <div className="md:col-span-2 space-y-8">
          {/* General Information */}
          <section className="bg-[#0A0A0A] border border-[#1A1A1A] p-6">
            <h2 className="text-sm font-medium text-white uppercase tracking-wider mb-6 flex items-center gap-2">
              <HardHat className="h-4 w-4 text-[#A68B5B]" />
              Contact Details
            </h2>
            <div className="grid grid-cols-2 gap-y-6 gap-x-8">
              <div>
                <p className="text-xs text-[#718096] uppercase tracking-wider mb-1">
                  Contact Name
                </p>
                <p className="text-sm text-white">{sub.contactName || "—"}</p>
              </div>
              <div>
                <p className="text-xs text-[#718096] uppercase tracking-wider mb-1">
                  Email
                </p>
                {sub.email ? (
                  <p className="text-sm text-white flex items-center gap-2">
                    <Mail className="h-3.5 w-3.5 text-[#4A5568]" />
                    {sub.email}
                  </p>
                ) : (
                  <p className="text-sm text-[#4A5568]">Not provided</p>
                )}
              </div>
              <div>
                <p className="text-xs text-[#718096] uppercase tracking-wider mb-1">
                  Phone
                </p>
                {sub.phone ? (
                  <p className="text-sm text-white flex items-center gap-2">
                    <Phone className="h-3.5 w-3.5 text-[#4A5568]" />
                    {sub.phone}
                  </p>
                ) : (
                  <p className="text-sm text-[#4A5568]">Not provided</p>
                )}
              </div>
              <div>
                <p className="text-xs text-[#718096] uppercase tracking-wider mb-1">
                  License Number
                </p>
                <p className="text-sm text-white">{sub.licenseNumber || "—"}</p>
              </div>
            </div>
          </section>

          {/* Task Summary (Preview) */}
          <section className="bg-[#0A0A0A] border border-[#1A1A1A] p-6">
            <h2 className="text-sm font-medium text-white uppercase tracking-wider mb-6">
              Recent Tasks
            </h2>
            {sub.tasks && sub.tasks.length > 0 ? (
              <div className="space-y-4">
                {sub.tasks.map((task: any) => (
                  <div
                    key={task.id}
                    className="flex items-center justify-between p-4 bg-[#111111] border border-[#1A1A1A]"
                  >
                    <div>
                      <h4 className="text-sm text-white font-medium">
                        {task.title}
                      </h4>
                      <p className="text-xs text-[#718096] mt-1">
                        {task.project?.name}
                      </p>
                    </div>
                    <span
                      className={`text-[10px] uppercase tracking-wider px-2 py-1 ${
                        task.status === "completed"
                          ? "bg-[#4A9079]/10 text-[#4A9079]"
                          : task.status === "in_progress"
                            ? "bg-[#A68B5B]/10 text-[#A68B5B]"
                            : "bg-[#4A5568]/10 text-[#4A5568]"
                      }`}
                    >
                      {task.status.replace("_", " ")}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-[#4A5568]">No recent tasks found.</p>
            )}
          </section>
        </div>

        {/* Right Column - Portal Access */}
        <div className="space-y-8">
          <section className="bg-[#111111] border border-[#1A1A1A] p-6">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-sm font-medium text-white uppercase tracking-wider flex items-center gap-2">
                <Shield className="h-4 w-4 text-[#A68B5B]" />
                Portal Access
              </h2>
              {sub.hasPortalAccess && (
                <span className="text-[10px] font-medium text-[#4A9079] bg-[#4A9079]/10 px-2 py-1 uppercase tracking-wider">
                  Active
                </span>
              )}
            </div>

            {sub.hasPortalAccess ? (
              <div className="space-y-4">
                <p className="text-sm text-[#E1E1E1]">
                  This subcontractor has access to the vendor portal. They can
                  log in using their email and access token to update task
                  status and view assignments.
                </p>
                {newAccessData && (
                  <div className="bg-[#0A0A0A] border border-[#A68B5B]/50 p-4 mt-4">
                    <p className="text-xs text-[#A68B5B] uppercase tracking-wider mb-3">
                      New Token Generated!
                    </p>
                    <p className="text-xs text-[#718096] mb-4">
                      Share this information securely with the subcontractor.
                      The token will <strong>not</strong> be shown again.
                    </p>
                    <div className="space-y-3">
                      <div>
                        <span className="text-[10px] text-[#718096] uppercase tracking-wider block mb-1">
                          Portal URL
                        </span>
                        <div className="flex gap-2">
                          <code className="flex-1 bg-[#1A1A1A] px-2 py-1.5 text-xs text-white truncate">
                            {newAccessData.portalUrl}
                          </code>
                          <button
                            onClick={() => copyToClipboard(newAccessData.portalUrl)}
                            className="p-1.5 bg-[#1A1A1A] text-[#718096] hover:text-white"
                          >
                            <Copy className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                      <div>
                        <span className="text-[10px] text-[#718096] uppercase tracking-wider block mb-1">
                          Tenant ID
                        </span>
                        <div className="flex gap-2">
                          <code className="flex-1 bg-[#1A1A1A] px-2 py-1.5 text-xs text-white truncate">
                            {sub.tenantId}
                          </code>
                          <button
                            onClick={() => copyToClipboard(sub.tenantId)}
                            className="p-1.5 bg-[#1A1A1A] text-[#718096] hover:text-white"
                          >
                            <Copy className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                      <div>
                        <span className="text-[10px] text-[#718096] uppercase tracking-wider block mb-1">
                          Access Token
                        </span>
                        <div className="flex gap-2">
                          <code className="flex-1 bg-[#1A1A1A] px-2 py-1.5 text-xs text-[#A68B5B] font-medium break-all">
                            {newAccessData.accessToken}
                          </code>
                          <button
                            onClick={() =>
                              copyToClipboard(newAccessData.accessToken)
                            }
                            className="p-1.5 bg-[#1A1A1A] text-[#718096] hover:text-white"
                          >
                            <Copy className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
                <div className="pt-4 border-t border-[#1A1A1A]">
                  <button
                    onClick={() => revokePortalAccessMutation.mutate()}
                    disabled={revokePortalAccessMutation.isPending}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2 border border-[#9E534F] text-[#D4796E] text-xs uppercase tracking-wider hover:bg-[#9E534F]/10 transition-colors disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Revoke Access
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-sm text-[#718096]">
                  Portal access is currently disabled. Enable access to allow
                  this subcontractor to view their tasks and update progress.
                </p>
                <button
                  onClick={() => generatePortalAccessMutation.mutate()}
                  disabled={generatePortalAccessMutation.isPending}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-[#A68B5B] text-[#0A0A0A] text-xs font-medium uppercase tracking-wider hover:bg-[#8A7048] transition-colors disabled:opacity-50"
                >
                  <Key className="h-4 w-4" />
                  Generate Portal Access
                </button>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
