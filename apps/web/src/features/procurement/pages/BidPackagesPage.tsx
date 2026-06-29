import { useParams, Link } from "react-router-dom";
import { useBidPackages, type BidPackage } from "../../../lib/api/bidding.api";
import { FileText, ChevronRight } from "lucide-react";

export function BidPackagesPage() {
  const { projectId } = useParams();
  const { data: packages, isLoading } = useBidPackages(projectId!);

  if (isLoading) {
    return <div className="p-8 text-center text-slate-500">Loading bid packages...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Bid Packages</h1>
          <p className="text-sm text-slate-500">Manage procurement packages and bids</p>
        </div>
        <button className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700">
          Create Package
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {packages?.map((pkg: BidPackage) => (
          <div key={pkg.id} className="bg-white rounded-xl border border-slate-200 overflow-hidden hover:shadow-md transition-shadow">
            <div className="p-5 border-b border-slate-100">
              <div className="flex items-start justify-between mb-2">
                <div className="bg-blue-50 text-blue-700 p-2 rounded-lg">
                  <FileText className="w-5 h-5" />
                </div>
                <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${
                  pkg.status === 'OPEN' ? 'bg-emerald-100 text-emerald-700' :
                  pkg.status === 'DRAFT' ? 'bg-slate-100 text-slate-700' :
                  'bg-indigo-100 text-indigo-700'
                }`}>
                  {pkg.status}
                </span>
              </div>
              <h3 className="text-lg font-semibold text-slate-900 mb-1">{pkg.title}</h3>
              <p className="text-sm text-slate-500 line-clamp-2">{pkg.scopeOfWork}</p>
            </div>
            <div className="bg-slate-50 p-4 flex items-center justify-between">
              <div className="text-sm">
                <span className="font-medium text-slate-900">{pkg._count?.bids || 0}</span>
                <span className="text-slate-500 ml-1">Bids Received</span>
              </div>
              <Link 
                to={`/projects/${projectId}/procurement/bid-packages/${pkg.id}/leveling`}
                className="flex items-center text-sm font-medium text-blue-600 hover:text-blue-700"
              >
                Leveling Matrix
                <ChevronRight className="w-4 h-4 ml-1" />
              </Link>
            </div>
          </div>
        ))}

        {(!packages || packages.length === 0) && (
          <div className="col-span-full p-12 text-center border-2 border-dashed border-slate-200 rounded-xl">
            <h3 className="text-lg font-medium text-slate-900 mb-2">No Bid Packages Found</h3>
            <p className="text-slate-500 mb-4">Create your first bid package to start collecting bids.</p>
          </div>
        )}
      </div>
    </div>
  );
}
