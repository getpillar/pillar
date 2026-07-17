import { useParams, Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useAvailabilityMatrix } from "@/features/properties/hooks/usePropertyHierarchy";
import type { Unit } from "@pillar/shared";

export function AvailabilityMatrixPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { data: response, isLoading } = useAvailabilityMatrix(projectId!);
  const units = response?.data?.data || [];

  if (isLoading) return <div className="p-8">Loading matrix...</div>;

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex items-center gap-4">
        <Link
          to={`/projects/${projectId}`}
          className="p-2 hover:bg-gray-100 rounded-full transition-colors"
        >
          <ArrowLeft className="w-5 h-5 text-gray-600" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            Availability Matrix
          </h1>
          <p className="text-sm text-gray-500">
            Live view of unit statuses across all towers
          </p>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        {units.length === 0 ? (
          <div className="p-12 text-center text-gray-500">
            No units found in this project. Build your property hierarchy first.
          </div>
        ) : (
          <div className="p-6 grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
            {units.map((unit: Unit) => (
              <div
                key={unit.id}
                className={`p-4 rounded-lg border flex flex-col items-center justify-center text-center
                  ${unit.status === "available" ? "bg-green-50 border-green-200 text-green-700" : ""}
                  ${unit.status === "booked" ? "bg-yellow-50 border-yellow-200 text-yellow-700" : ""}
                  ${unit.status === "sold" ? "bg-red-50 border-red-200 text-red-700" : ""}
                  ${unit.status === "blocked" ? "bg-gray-50 border-gray-200 text-gray-700" : ""}
                `}
              >
                <div className="font-bold text-lg">{unit.unitNumber}</div>
                <div className="text-xs uppercase font-medium tracking-wider mt-1">
                  {unit.status}
                </div>
                <div className="text-xs mt-2 opacity-75">{unit.unitType}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
