import { useState } from "react";
import {
  useWarrantyClaims,
  useCreateWarrantyClaim,
  useCustomerDashboard,
} from "@/features/portals/customer/hooks/useCustomerPortal";
import { LoadingSpinner } from "@/components/ui";
import { ShieldCheck, Plus, Clock } from "lucide-react";
import { format } from "date-fns";

interface Booking {
  id: string;
  unitNo: string;
}

interface Claim {
  id: string;
  title: string;
  status: string;
  unitNumber?: string;
  description?: string;
  unit?: { unitNo?: string; unitNumber?: string };
  createdAt: string | Date;
}

export function CustomerWarrantyPage() {
  const { data: claims, isLoading: claimsLoading } = useWarrantyClaims();
  const { data: dashboardData, isLoading: dashLoading } =
    useCustomerDashboard();
  const createMutation = useCreateWarrantyClaim();

  const [isCreating, setIsCreating] = useState(false);
  const [newClaim, setNewClaim] = useState({
    unitId: "",
    title: "",
    description: "",
  });

  if (claimsLoading || dashLoading) return <LoadingSpinner />;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    createMutation.mutate(newClaim, {
      onSuccess: () => {
        setIsCreating(false);
        setNewClaim({ unitId: "", title: "", description: "" });
      },
    });
  };

  return (
    <div className="space-y-8 max-w-5xl mx-auto pb-20 md:pb-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Warranty & Claims
          </h1>
          <p className="mt-2 text-slate-500">
            Manage your post-handover warranty claims and track their status.
          </p>
        </div>
        <button
          onClick={() => setIsCreating(!isCreating)}
          className="flex items-center gap-2 bg-blue-600 text-white px-5 py-2.5 rounded-xl font-medium hover:bg-blue-700 transition-colors"
        >
          {isCreating ? (
            "Cancel"
          ) : (
            <>
              <Plus className="h-5 w-5" /> File a Claim
            </>
          )}
        </button>
      </div>

      {isCreating && (
        <div className="bg-white dark:bg-slate-900 border dark:border-slate-800 rounded-2xl p-6 md:p-8 animate-in slide-in-from-top-4">
          <h2 className="text-xl font-bold mb-6">File a Warranty Claim</h2>
          <form onSubmit={handleCreate} className="space-y-5 max-w-2xl">
            <div>
              <label className="block text-sm font-medium mb-1">
                Select Property
              </label>
              <select
                required
                value={newClaim.unitId}
                onChange={(e) =>
                  setNewClaim({ ...newClaim, unitId: e.target.value })
                }
                className="w-full p-3 bg-slate-50 border rounded-xl dark:bg-slate-800 dark:border-slate-700"
              >
                <option value="">Select a unit...</option>
                {dashboardData?.bookings.map((booking: Booking) => (
                  <option key={booking.id} value={booking.id}>
                    Unit {booking.unitNo}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">
                Issue Title
              </label>
              <input
                required
                type="text"
                value={newClaim.title}
                onChange={(e) =>
                  setNewClaim({ ...newClaim, title: e.target.value })
                }
                className="w-full p-3 bg-slate-50 border rounded-xl dark:bg-slate-800 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">
                Description
              </label>
              <textarea
                required
                rows={4}
                value={newClaim.description}
                onChange={(e) =>
                  setNewClaim({ ...newClaim, description: e.target.value })
                }
                className="w-full p-3 bg-slate-50 border rounded-xl dark:bg-slate-800 dark:border-slate-700 resize-none"
              />
            </div>
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="px-6 py-3 bg-blue-600 text-white font-medium rounded-xl hover:bg-blue-700 transition-colors"
            >
              {createMutation.isPending ? "Submitting..." : "Submit Claim"}
            </button>
          </form>
        </div>
      )}

      <div className="grid gap-6">
        {claims?.length === 0 && !isCreating ? (
          <div className="text-center py-12 bg-white dark:bg-slate-900 border dark:border-slate-800 rounded-2xl">
            <ShieldCheck className="mx-auto h-12 w-12 text-slate-300 mb-4" />
            <h3 className="text-lg font-medium text-slate-900 dark:text-white">
              No claims filed
            </h3>
            <p className="text-slate-500 mt-1">
              You haven't submitted any warranty claims yet.
            </p>
          </div>
        ) : (
          claims?.map((claim: Claim) => (
            <div
              key={claim.id}
              className="bg-white dark:bg-slate-900 border dark:border-slate-800 rounded-2xl p-6"
            >
              <div className="flex justify-between items-start">
                <div>
                  <h3 className="text-lg font-bold">{claim.title}</h3>
                  <p className="text-sm text-slate-500 mt-1">
                    Unit {claim.unit?.unitNumber}
                  </p>
                </div>
                <span
                  className={`px-3 py-1 text-xs font-medium rounded-full capitalize ${
                    claim.status === "resolved"
                      ? "bg-emerald-100 text-emerald-700"
                      : claim.status === "rejected"
                        ? "bg-red-100 text-red-700"
                        : "bg-amber-100 text-amber-700"
                  }`}
                >
                  {claim.status}
                </span>
              </div>
              <p className="mt-4 text-slate-600 dark:text-slate-300">
                {claim.description}
              </p>
              <div className="mt-4 pt-4 border-t dark:border-slate-800 flex items-center gap-4 text-sm text-slate-500">
                <span className="flex items-center gap-1">
                  <Clock className="h-4 w-4" /> Filed on{" "}
                  {format(new Date(claim.createdAt), "MMM dd, yyyy")}
                </span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
