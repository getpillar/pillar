import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  ShieldCheck,
  AlertTriangle,
  XCircle,
  Building2,
  CheckCircle,
} from "lucide-react";
import type { CreateInsuranceCertificateInput } from "@pillar/shared";
import { insuranceCertificateApi, subcontractorApi } from "@/lib/api";
import { complianceKeys, subcontractorKeys } from "@/lib/query-keys";
import { formatCurrency } from "@pillar/shared";
import { TableSkeleton } from "@/components/ui/TableSkeleton";

import type { LucideIcon } from "lucide-react";

interface InsuranceCertificateItem {
  id: string;
  certificateType: string;
  policyNumber: string;
  insurer: string;
  status: string;
  expirationDate: string;
  coverageAmount?: number | null;
  daysToExpiry?: number | null;
  isExpired?: boolean;
  isExpiringSoon?: boolean;
  subcontractor?: { id: string; companyName: string } | null;
  project?: { id: string; name: string } | null;
}

const statusConfig: Record<
  string,
  { icon: LucideIcon; color: string; label: string }
> = {
  active: {
    icon: ShieldCheck,
    color: "bg-green-950/20 text-green-400",
    label: "Active",
  },
  expiring_soon: {
    icon: AlertTriangle,
    color: "bg-amber-100 text-amber-400",
    label: "Expiring Soon",
  },
  expired: {
    icon: XCircle,
    color: "bg-red-100 text-red-400",
    label: "Expired",
  },
  renewed: {
    icon: CheckCircle,
    color: "bg-blue-100 text-[#8E7548]",
    label: "Renewed",
  },
  cancelled: {
    icon: XCircle,
    color: "bg-[#1A1A1A] text-[#E1E1E1]",
    label: "Cancelled",
  },
};

export function InsuranceCertificatesPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [showCreate, setShowCreate] = useState(false);
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: complianceKeys.insuranceCertificates(projectId),
    queryFn: () =>
      projectId
        ? insuranceCertificateApi.getByProject(projectId)
        : insuranceCertificateApi.list(),
  });

  const { data: subcontractorsData } = useQuery({
    queryKey: subcontractorKeys.all,
    queryFn: () => subcontractorApi.list(),
  });

  const createMutation = useMutation({
    mutationFn: (data: CreateInsuranceCertificateInput) =>
      insuranceCertificateApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: complianceKeys.insuranceCertificates(),
      });
      setShowCreate(false);
    },
  });

  const certificates = data?.data?.data || [];
  const subcontractors = subcontractorsData?.data?.data || [];

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-xl font-bold text-white">
            Insurance Certificates
          </h2>
          <p className="text-sm text-[#718096]">
            Track and manage subcontractor COIs
          </p>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="inline-flex items-center gap-2 px-4 py-2 bg-[#A68B5B] text-white font-medium rounded-lg hover:bg-[#A68B5B]/90"
        >
          <Plus className="h-5 w-5" />
          Add Certificate
        </button>
      </div>

      {isLoading ? (
        <TableSkeleton columns={5} rows={4} />
      ) : certificates.length === 0 ? (
        <div className="text-center py-12 bg-[#111111] rounded border border-[#1A1A1A]">
          <ShieldCheck className="h-12 w-12 text-[#4A5568] mx-auto mb-4" />
          <h3 className="font-medium text-white">No insurance certificates</h3>
          <p className="text-[#718096]">
            Add a COI to start tracking compliance.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {certificates.map((cert: InsuranceCertificateItem) => {
            const config = statusConfig[cert.status] || statusConfig.active;
            const StatusIcon = config.icon;

            return (
              <div
                key={cert.id}
                className={`bg-[#111111] rounded border p-4 ${
                  cert.isExpired
                    ? "border-red-200 bg-red-950/20"
                    : cert.isExpiringSoon
                      ? "border-amber-200 bg-amber-950/20"
                      : "border-[#1A1A1A]"
                }`}
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-start gap-3">
                    <div
                      className={`p-2 rounded-lg ${config.color.split(" ")[0]} bg-opacity-50`}
                    >
                      <StatusIcon
                        className={`h-5 w-5 ${config.color.split(" ")[1]}`}
                      />
                    </div>
                    <div>
                      <h3 className="font-semibold text-white capitalize">
                        {cert.certificateType.replace(/_/g, " ")}
                      </h3>
                      <div className="text-sm text-[#718096] mt-1 flex items-center gap-2">
                        <Building2 className="h-4 w-4" />
                        <span>
                          {cert.subcontractor?.companyName ||
                            "Unknown Subcontractor"}
                        </span>
                      </div>
                      <p className="text-sm text-[#718096] mt-1">
                        Policy: {cert.policyNumber} &bull; Insurer:{" "}
                        {cert.insurer}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-sm font-medium ${config.color}`}
                    >
                      {config.label}
                    </span>
                    {cert.coverageAmount && (
                      <span className="text-sm font-medium text-[#E1E1E1]">
                        {formatCurrency(cert.coverageAmount)} limit
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-4 pt-4 border-t border-[#1A1A1A] grid grid-cols-2 gap-4 text-sm">
                  <div
                    className={
                      cert.isExpired
                        ? "text-red-400 font-medium"
                        : cert.isExpiringSoon
                          ? "text-amber-400 font-medium"
                          : "text-[#718096]"
                    }
                  >
                    <span className="text-[#718096] font-normal">Expires:</span>{" "}
                    {new Date(cert.expirationDate).toLocaleDateString()}
                    {cert.daysToExpiry != null &&
                      cert.daysToExpiry > 0 &&
                      !cert.isExpired && (
                        <span className="ml-1">({cert.daysToExpiry} days)</span>
                      )}
                  </div>
                  {cert.project && (
                    <div className="text-right text-[#718096]">
                      Project:{" "}
                      <span className="font-medium">{cert.project.name}</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Modal */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-[#111111] rounded w-full max-w-xl p-6">
            <h2 className="text-xl font-bold text-white mb-4">
              Add Insurance Certificate
            </h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const formData = new FormData(e.currentTarget);
                createMutation.mutate({
                  subcontractorId: formData.get("subcontractorId") as string,
                  projectId: projectId || undefined,
                  certificateType: formData.get("certificateType") as string,
                  policyNumber: formData.get("policyNumber") as string,
                  insurer: formData.get("insurer") as string,
                  effectiveDate: formData.get("effectiveDate") as string,
                  expirationDate: formData.get("expirationDate") as string,
                  coverageAmount: formData.get("coverageAmount")
                    ? Number(formData.get("coverageAmount"))
                    : undefined,
                  status: "active",
                  additionalInsured: false,
                  reminderDays: 30,
                });
              }}
            >
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                    Subcontractor *
                  </label>
                  <select
                    name="subcontractorId"
                    required
                    className="w-full px-4 py-2 border border-[#1A1A1A] rounded-lg"
                  >
                    <option value="">Select subcontractor</option>
                    {subcontractors.map(
                      (sub: { id: string; companyName: string }) => (
                        <option key={sub.id} value={sub.id}>
                          {sub.companyName}
                        </option>
                      ),
                    )}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                      Certificate Type *
                    </label>
                    <select
                      name="certificateType"
                      required
                      className="w-full px-4 py-2 border border-[#1A1A1A] rounded-lg"
                    >
                      <option value="">Select type</option>
                      <option value="general_liability">
                        General Liability
                      </option>
                      <option value="workers_comp">Workers Comp</option>
                      <option value="auto_liability">Auto Liability</option>
                      <option value="umbrella">Umbrella</option>
                      <option value="professional_liability">
                        Professional Liability
                      </option>
                      <option value="builders_risk">Builders Risk</option>
                      <option value="other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                      Coverage Amount ($)
                    </label>
                    <input
                      name="coverageAmount"
                      type="number"
                      step="0.01"
                      className="w-full px-4 py-2 border border-[#1A1A1A] rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                      Policy Number *
                    </label>
                    <input
                      name="policyNumber"
                      required
                      className="w-full px-4 py-2 border border-[#1A1A1A] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                      Insurer Company *
                    </label>
                    <input
                      name="insurer"
                      required
                      className="w-full px-4 py-2 border border-[#1A1A1A] rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                      Effective Date *
                    </label>
                    <input
                      name="effectiveDate"
                      type="date"
                      required
                      className="w-full px-4 py-2 border border-[#1A1A1A] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                      Expiration Date *
                    </label>
                    <input
                      name="expirationDate"
                      type="date"
                      required
                      className="w-full px-4 py-2 border border-[#1A1A1A] rounded-lg"
                    />
                  </div>
                </div>
              </div>

              <div className="flex gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="flex-1 py-2 border border-[#1A1A1A] rounded-lg hover:bg-[#0A0A0A]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="flex-1 py-2 bg-[#A68B5B] text-white rounded-lg hover:bg-[#A68B5B]/90 disabled:opacity-50"
                >
                  {createMutation.isPending ? "Adding..." : "Add Certificate"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
