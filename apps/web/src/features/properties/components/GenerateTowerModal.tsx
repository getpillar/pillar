import React, { useState } from "react";
import { X, Building2 } from "lucide-react";
import { useGenerateTower } from "@/features/properties/hooks/usePropertyHierarchy";
import type { GenerateTowerInput } from "@pillar/shared";

interface GenerateTowerModalProps {
  projectId: string;
  isOpen: boolean;
  onClose: () => void;
}

export function GenerateTowerModal({
  projectId,
  isOpen,
  onClose,
}: GenerateTowerModalProps) {
  const [formData, setFormData] = useState<GenerateTowerInput>({
    name: "",
    type: "residential",
    totalFloors: 10,
    unitsPerFloor: 4,
    unitType: "2BHK",
    basePrice: 0,
  });

  const { mutate: generateTower, isPending } = useGenerateTower();

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    generateTower(
      { projectId, data: formData },
      {
        onSuccess: () => {
          onClose();
        },
      },
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-xl shadow-lg w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between p-4 border-b border-gray-100">
          <div className="flex items-center gap-2 text-indigo-600">
            <Building2 className="w-5 h-5" />
            <h2 className="font-semibold text-gray-900">
              Generate Tower Wizard
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Tower Name
            </label>
            <input
              type="text"
              required
              value={formData.name}
              onChange={(e) =>
                setFormData({ ...formData, name: e.target.value })
              }
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              placeholder="e.g. Tower A"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Total Floors
              </label>
              <input
                type="number"
                required
                min={1}
                max={200}
                value={formData.totalFloors}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    totalFloors: parseInt(e.target.value) || 0,
                  })
                }
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Units per Floor
              </label>
              <input
                type="number"
                required
                min={1}
                max={100}
                value={formData.unitsPerFloor}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    unitsPerFloor: parseInt(e.target.value) || 0,
                  })
                }
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Tower Type
              </label>
              <select
                value={formData.type}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    type: e.target.value as
                      | "residential"
                      | "commercial"
                      | "mixed",
                  })
                }
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
              >
                <option value="residential">Residential</option>
                <option value="commercial">Commercial</option>
                <option value="mixed">Mixed</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Unit Type
              </label>
              <select
                value={formData.unitType}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    unitType: e.target.value as
                      | "1BHK"
                      | "2BHK"
                      | "3BHK"
                      | "shop"
                      | "office",
                  })
                }
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
              >
                <option value="1BHK">1BHK</option>
                <option value="2BHK">2BHK</option>
                <option value="3BHK">3BHK</option>
                <option value="shop">Shop</option>
                <option value="office">Office</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Base Price (Optional)
            </label>
            <input
              type="number"
              min={0}
              value={formData.basePrice || ""}
              onChange={(e) =>
                setFormData({
                  ...formData,
                  basePrice: parseInt(e.target.value) || undefined,
                })
              }
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              placeholder="0.00"
            />
          </div>

          <div className="pt-4 flex justify-end gap-3 border-t border-gray-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-gray-700 hover:text-gray-800 hover:bg-gray-50 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors disabled:opacity-50 flex items-center gap-2"
            >
              {isPending ? "Generating..." : "Generate Tower"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
