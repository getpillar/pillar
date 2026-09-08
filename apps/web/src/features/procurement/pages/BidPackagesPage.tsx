import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useBidPackages, type BidPackage } from "@/lib/api/bidding.api";
import { FileText, ChevronRight, Plus } from "lucide-react";
import { CreateBidPackageModal } from "@/features/procurement/components/CreateBidPackageModal";

export function BidPackagesPage() {
  const { projectId } = useParams();
  const { data: packages, isLoading } = useBidPackages(projectId!);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  if (isLoading) {
    return (
      <div className="p-8 text-center text-slate-500">
        Loading bid packages...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold text-white">Bid Packages</h1>
        <button
          type="button"
          onClick={() => setIsCreateModalOpen(true)}
          className="flex items-center gap-2 bg-[#A68B5B] text-[#0A0A0A] font-semibold px-4 py-2 rounded hover:bg-[#A68B5B]/90 transition-all duration-200"
        >
          <Plus className="w-4 h-4" />
          Create Package
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {packages?.map((pkg: BidPackage) => (
          <div
            key={pkg.id}
            className="bg-[#111111] rounded border border-[#1A1A1A] overflow-hidden hover:border-[#2A2A2A] transition-all"
          >
            <div className="p-5 border-b border-[#1A1A1A]">
              <div className="flex items-start justify-between mb-2">
                <div className="bg-blue-950/40 text-blue-400 p-2 rounded">
                  <FileText className="w-5 h-5" />
                </div>
                <span
                  className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${
                    pkg.status === "OPEN"
                      ? "bg-emerald-950/20 text-emerald-400 border-emerald-900/30"
                      : pkg.status === "DRAFT"
                        ? "bg-[#1A1A1A] text-[#718096] border-zinc-800"
                        : "bg-indigo-950/20 text-indigo-400 border-indigo-900/30"
                  }`}
                >
                  {pkg.status}
                </span>
              </div>
              <h3 className="text-lg font-semibold text-white mb-1">
                {pkg.title}
              </h3>
              <p className="text-sm text-[#718096] line-clamp-2">
                {pkg.scopeOfWork}
              </p>
            </div>
            <div className="bg-[#0A0A0A] p-4 flex items-center justify-between border-t border-[#1A1A1A]/30">
              <div className="text-sm">
                <span className="font-semibold text-white">
                  {pkg._count?.bids || 0}
                </span>
                <span className="text-[#718096] ml-1">Bids Received</span>
              </div>
              <Link
                to={`/projects/${projectId}/procurement/bid-packages/${pkg.id}/leveling`}
                className="flex items-center text-sm font-semibold text-[#A68B5B] hover:text-[#8E7548] transition-colors"
              >
                Leveling Matrix
                <ChevronRight className="w-4 h-4 ml-1" />
              </Link>
            </div>
          </div>
        ))}

        {(!packages || packages.length === 0) && (
          <div className="col-span-full p-12 text-center border border-dashed border-[#1A1A1A] rounded bg-[#111111]">
            <h3 className="text-lg font-medium text-white mb-2">
              No Bid Packages Found
            </h3>
            <p className="text-[#718096] mb-4">
              Create your first bid package to start collecting bids.
            </p>
            <button
              type="button"
              onClick={() => setIsCreateModalOpen(true)}
              className="inline-flex items-center gap-2 bg-[#A68B5B] text-[#0A0A0A] font-semibold px-4 py-2 rounded hover:bg-[#A68B5B]/90 transition-all duration-200"
            >
              <Plus className="w-4 h-4" />
              Create Bid Package
            </button>
          </div>
        )}
      </div>

      <CreateBidPackageModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        projectId={projectId!}
      />
    </div>
  );
}
