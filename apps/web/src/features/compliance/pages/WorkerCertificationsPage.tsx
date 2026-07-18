import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  Award,
  Calendar,
  FileText,
  CheckCircle,
  AlertTriangle,
  XCircle,
} from "lucide-react";
import type {
  CreateWorkerCertificationInput,
  WorkerCertificationCategory,
} from "@pillar/shared";
import { complianceApi } from "@/lib/api";
import { complianceKeys, laborKeys } from "@/lib/query-keys";
import { workerApi } from "@/lib/api/labor.api";

import type { LucideIcon } from "lucide-react";
import type {
  WorkerCertification,
  WorkerCertificationStatus,
} from "@pillar/shared";

const statusConfig: Record<
  WorkerCertificationStatus,
  { icon: LucideIcon; color: string; bg: string; label: string }
> = {
  valid: {
    icon: CheckCircle,
    color: "text-green-400",
    bg: "bg-green-950/20",
    label: "Valid",
  },
  expiring_soon: {
    icon: AlertTriangle,
    color: "text-amber-400",
    bg: "bg-amber-100",
    label: "Expiring Soon",
  },
  expired: {
    icon: XCircle,
    color: "text-red-400",
    bg: "bg-red-100",
    label: "Expired",
  },
  revoked: {
    icon: XCircle,
    color: "text-[#E1E1E1]",
    bg: "bg-[#1A1A1A]",
    label: "Revoked",
  },
  pending_renewal: {
    icon: Calendar,
    color: "text-[#8E7548]",
    bg: "bg-blue-100",
    label: "Pending Renewal",
  },
};

export function WorkerCertificationsPage() {
  const queryClient = useQueryClient();
  const [selectedWorkerId, setSelectedWorkerId] = useState<string>("");
  const [showCreate, setShowCreate] = useState(false);

  // Get all workers for dropdown
  const { data: workersData } = useQuery({
    queryKey: laborKeys.workersList(),
    queryFn: () => workerApi.getWorkers({}),
  });

  const { data: certsData, isLoading } = useQuery({
    queryKey: complianceKeys.workerCertifications(selectedWorkerId!),
    queryFn: () => complianceApi.getWorkerCertifications(selectedWorkerId),
    enabled: !!selectedWorkerId,
  });

  const createMutation = useMutation({
    mutationFn: (data: CreateWorkerCertificationInput) =>
      complianceApi.createWorkerCertification(data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: complianceKeys.workerCertifications(selectedWorkerId!),
      });
      setShowCreate(false);
    },
  });

  const workers = workersData || [];
  const certs = certsData?.data?.data || [];

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h2 className="text-2xl font-bold text-white">
            Worker Certifications
          </h2>
          <p className="text-sm text-[#718096] mt-1">
            Manage OSHA, Crane, and other worker certifications
          </p>
        </div>
        {selectedWorkerId && (
          <button
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#A68B5B] text-white font-medium rounded-lg hover:bg-[#A68B5B]/90"
          >
            <Plus className="h-5 w-5" />
            Add Certification
          </button>
        )}
      </div>

      <div className="mb-8">
        <label className="block text-sm font-medium text-[#E1E1E1] mb-2">
          Select Worker
        </label>
        <select
          value={selectedWorkerId}
          onChange={(e) => setSelectedWorkerId(e.target.value)}
          className="w-full max-w-md px-4 py-2 border border-[#1A1A1A] rounded-lg shadow-sm focus:ring-blue-500 focus:border-blue-500"
        >
          <option value="">-- Choose a worker --</option>
          {workers.map(
            (worker: {
              id: string;
              name: string;
              trade?: string | null;
              role?: string | null;
            }) => (
              <option key={worker.id} value={worker.id}>
                {worker.name} ({worker.trade || worker.role})
              </option>
            ),
          )}
        </select>
      </div>

      {!selectedWorkerId ? (
        <div className="text-center py-16 bg-[#111111] border border-[#1A1A1A] rounded">
          <Award className="mx-auto h-12 w-12 text-[#4A5568] mb-3" />
          <h3 className="text-lg font-medium text-white">No Worker Selected</h3>
          <p className="text-[#718096]">
            Select a worker from the dropdown above to view or add
            certifications.
          </p>
        </div>
      ) : isLoading ? (
        <div className="py-12 text-center text-[#718096]">
          Loading certifications...
        </div>
      ) : certs.length === 0 ? (
        <div className="text-center py-16 bg-[#111111] border border-[#1A1A1A] rounded">
          <FileText className="mx-auto h-12 w-12 text-[#4A5568] mb-3" />
          <h3 className="text-lg font-medium text-white">
            No Certifications on File
          </h3>
          <p className="text-[#718096] mb-4">
            This worker does not have any recorded certifications.
          </p>
          <button
            onClick={() => setShowCreate(true)}
            className="text-[#A68B5B] font-medium hover:underline"
          >
            Add their first certification
          </button>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {certs.map((cert: WorkerCertification) => {
            const conf = statusConfig[cert.status] || statusConfig.valid;
            const StatusIcon = conf.icon;

            return (
              <div
                key={cert.id}
                className="bg-[#111111] border border-[#1A1A1A] rounded p-5 hover:shadow-md transition-shadow"
              >
                <div className="flex justify-between items-start mb-4">
                  <div
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium ${conf.bg} ${conf.color}`}
                  >
                    <StatusIcon className="h-3.5 w-3.5" />
                    {conf.label}
                  </div>
                  {cert.daysToExpiry !== null &&
                    cert.daysToExpiry !== undefined && (
                      <span className="text-xs font-medium text-[#718096] bg-[#1A1A1A] px-2 py-1 rounded">
                        {cert.daysToExpiry <= 0
                          ? "Expired"
                          : `${cert.daysToExpiry}d left`}
                      </span>
                    )}
                </div>

                <h3 className="text-lg font-bold text-white mb-1">
                  {cert.certName}
                </h3>
                <p className="text-sm text-[#718096] mb-4 uppercase tracking-wider">
                  {cert.category.replace(/_/g, " ")}
                </p>

                <div className="space-y-2 text-sm text-[#718096] mb-4">
                  {cert.certNumber && (
                    <div className="flex justify-between">
                      <span className="text-[#718096]">ID:</span>
                      <span className="font-medium">{cert.certNumber}</span>
                    </div>
                  )}
                  {cert.issuingBody && (
                    <div className="flex justify-between">
                      <span className="text-[#718096]">Issuer:</span>
                      <span className="font-medium">{cert.issuingBody}</span>
                    </div>
                  )}
                </div>

                <div className="pt-4 border-t border-[#1A1A1A] grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <span className="block text-xs text-[#718096] mb-1">
                      Issued
                    </span>
                    <span className="font-medium">
                      {new Date(cert.issuedAt).toLocaleDateString()}
                    </span>
                  </div>
                  <div>
                    <span className="block text-xs text-[#718096] mb-1">
                      Expires
                    </span>
                    <span className="font-medium">
                      {cert.expiresAt
                        ? new Date(cert.expiresAt).toLocaleDateString()
                        : "Never"}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Modal */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-[#111111] rounded w-full max-w-lg p-6">
            <h2 className="text-xl font-bold text-white mb-6">
              Add Certification
            </h2>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const formData = new FormData(e.currentTarget);
                createMutation.mutate({
                  workerId: selectedWorkerId,
                  certName: formData.get("certName") as string,
                  category: formData.get(
                    "category",
                  ) as WorkerCertificationCategory,
                  certNumber:
                    (formData.get("certNumber") as string) || undefined,
                  issuingBody:
                    (formData.get("issuingBody") as string) || undefined,
                  issuedAt: formData.get("issuedAt") as string,
                  expiresAt: (formData.get("expiresAt") as string) || undefined,
                  reminderDays: 30,
                });
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                  Certificate Name *
                </label>
                <input
                  name="certName"
                  required
                  placeholder="e.g. OSHA 30"
                  className="w-full px-4 py-2 border border-[#1A1A1A] rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                    Category *
                  </label>
                  <select
                    name="category"
                    required
                    className="w-full px-4 py-2 border border-[#1A1A1A] rounded-lg"
                  >
                    <option value="osha">OSHA</option>
                    <option value="crane">Crane / Hoist</option>
                    <option value="first_aid">First Aid / CPR</option>
                    <option value="welding">Welding</option>
                    <option value="electrical">Electrical</option>
                    <option value="forklift">Forklift</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                    Certificate Number
                  </label>
                  <input
                    name="certNumber"
                    className="w-full px-4 py-2 border border-[#1A1A1A] rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                  Issuing Body
                </label>
                <input
                  name="issuingBody"
                  placeholder="e.g. OSHA, State of Texas"
                  className="w-full px-4 py-2 border border-[#1A1A1A] rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                    Issue Date *
                  </label>
                  <input
                    type="date"
                    name="issuedAt"
                    required
                    className="w-full px-4 py-2 border border-[#1A1A1A] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                    Expiry Date
                  </label>
                  <input
                    type="date"
                    name="expiresAt"
                    className="w-full px-4 py-2 border border-[#1A1A1A] rounded-lg"
                  />
                </div>
              </div>

              <div className="flex gap-3 mt-8 pt-4 border-t border-[#1A1A1A]">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="flex-1 py-2.5 border border-[#1A1A1A] rounded-lg hover:bg-[#0A0A0A] font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="flex-1 py-2.5 bg-[#A68B5B] text-white rounded-lg hover:bg-[#A68B5B]/90 disabled:opacity-50 font-medium"
                >
                  {createMutation.isPending
                    ? "Saving..."
                    : "Save Certification"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
