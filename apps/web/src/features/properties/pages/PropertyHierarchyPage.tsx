import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { ArrowLeft, Building, Plus } from "lucide-react";
import { useTowers } from "@/features/properties/hooks/usePropertyHierarchy";
import { GenerateTowerModal } from "@/features/properties/components/GenerateTowerModal";
import type { Tower } from "@pillar/shared";

export function PropertyHierarchyPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { data: response, isLoading } = useTowers(projectId!);
  const towers = response?.data?.data || [];
  const [isModalOpen, setIsModalOpen] = useState(false);

  if (isLoading) return <div className="p-8">Loading towers...</div>;

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Link
            to={`/projects/${projectId}`}
            className="p-2 hover:bg-gray-100 rounded-full transition-colors"
          >
            <ArrowLeft className="w-5 h-5 text-gray-600" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">
              Property Hierarchy
            </h1>
            <p className="text-sm text-gray-500">
              Manage towers, floors, and units
            </p>
          </div>
        </div>
        <button
          onClick={() => setIsModalOpen(true)}
          className="flex items-center gap-2 bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700"
        >
          <Plus className="w-4 h-4" />
          Generate Tower
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {towers.map((tower: Tower) => (
          <div
            key={tower.id}
            className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 flex flex-col"
          >
            <div className="flex items-center gap-3 mb-4">
              <div className="p-3 bg-indigo-50 rounded-lg text-indigo-600">
                <Building className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-semibold text-gray-900">{tower.name}</h3>
                <p className="text-sm text-gray-500">
                  {tower.type} • {tower.status}
                </p>
              </div>
            </div>

            <div className="mt-auto pt-4 border-t border-gray-100 flex justify-between items-center">
              <div className="text-sm">
                <span className="font-medium text-gray-900">
                  {tower.totalFloors}
                </span>
                <span className="text-gray-500 ml-1">Floors</span>
              </div>
              <button className="text-sm font-medium text-indigo-600 hover:text-indigo-700">
                Manage Floors
              </button>
            </div>
          </div>
        ))}
        {towers.length === 0 && (
          <div className="col-span-full py-12 text-center text-gray-500 bg-white rounded-xl border border-dashed border-gray-300">
            No towers added yet. Click "Generate Tower" to get started.
          </div>
        )}
      </div>

      <GenerateTowerModal
        projectId={projectId!}
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
      />
    </div>
  );
}
