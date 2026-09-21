import React, { useState } from "react";
import { X, HardHat, AlertCircle, Loader2 } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { projectsApi } from "@/lib/api";
import { projectKeys } from "@/lib/query-keys";
import type {
  CreateEquipmentInput,
  EquipmentCategory,
  EquipmentCondition,
  EquipmentStatus,
} from "@pillar/shared";

export interface CreateEquipmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: CreateEquipmentInput) => Promise<unknown> | void;
  isSubmitting?: boolean;
}

const CATEGORIES: { value: EquipmentCategory; label: string }[] = [
  { value: "tool", label: "Power & Hand Tools" },
  { value: "vehicle", label: "Fleet Vehicles & Trucks" },
  { value: "heavy_equipment", label: "Heavy Machinery & Earthmoving" },
  { value: "safety", label: "Safety & PPE Equipment" },
  { value: "electronics", label: "Electronics, Survey & Testing" },
  { value: "other", label: "General & Miscellaneous" },
];

const CONDITIONS: { value: EquipmentCondition; label: string }[] = [
  { value: "excellent", label: "Excellent (Like New)" },
  { value: "good", label: "Good (Normal Wear)" },
  { value: "fair", label: "Fair (Functional, Needs Review)" },
  { value: "poor", label: "Poor (Degraded)" },
  { value: "needs_repair", label: "Needs Repair (Unsafe/Broken)" },
];

const STATUSES: { value: EquipmentStatus; label: string }[] = [
  { value: "available", label: "Available in Inventory" },
  { value: "checked_out", label: "Checked Out to Job Site" },
  { value: "maintenance", label: "In Maintenance / Service" },
  { value: "retired", label: "Retired / Decommissioned" },
  { value: "lost", label: "Lost / Missing" },
];

export function CreateEquipmentModal({
  isOpen,
  onClose,
  onSubmit,
  isSubmitting = false,
}: CreateEquipmentModalProps) {
  const [assetTag, setAssetTag] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState<EquipmentCategory>("tool");
  const [condition, setCondition] = useState<EquipmentCondition>("good");
  const [status, setStatus] = useState<EquipmentStatus>("available");
  const [model, setModel] = useState("");
  const [manufacturer, setManufacturer] = useState("");
  const [serialNumber, setSerialNumber] = useState("");
  const [storageLocation, setStorageLocation] = useState("");
  const [maintenanceIntervalDays, setMaintenanceIntervalDays] = useState<
    number | undefined
  >(undefined);
  const [currentProjectId, setCurrentProjectId] = useState<string>("");
  const [notes, setNotes] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);

  // Fetch active projects for assignment
  const { data: projectsData } = useQuery({
    queryKey: projectKeys.all,
    queryFn: () => projectsApi.list().then((res) => res.data),
    enabled: isOpen,
  });

  const projects = projectsData?.data?.items || [];

  if (!isOpen) return null;

  const resetForm = () => {
    setAssetTag("");
    setName("");
    setCategory("tool");
    setCondition("good");
    setStatus("available");
    setModel("");
    setManufacturer("");
    setSerialNumber("");
    setStorageLocation("");
    setMaintenanceIntervalDays(undefined);
    setCurrentProjectId("");
    setNotes("");
    setValidationError(null);
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    const trimmedTag = assetTag.trim();
    const trimmedName = name.trim();

    if (!trimmedTag) {
      setValidationError("Asset Tag is required.");
      return;
    }
    if (!trimmedName) {
      setValidationError("Asset Name is required.");
      return;
    }

    const payload: CreateEquipmentInput = {
      assetTag: trimmedTag,
      name: trimmedName,
      category,
      condition,
      status,
      manufacturer: manufacturer.trim() || undefined,
      model: model.trim() || undefined,
      serialNumber: serialNumber.trim() || undefined,
      storageLocation: storageLocation.trim() || undefined,
      maintenanceIntervalDays: maintenanceIntervalDays
        ? Number(maintenanceIntervalDays)
        : undefined,
      currentProjectId: currentProjectId || undefined,
      notes: notes.trim() || undefined,
    };

    try {
      await onSubmit(payload);
      resetForm();
    } catch {
      // Error handling managed by caller or hook toast
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-equipment-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto"
    >
      <div className="bg-[#0D0D0D] border border-[#262626] rounded-lg shadow-2xl w-full max-w-2xl overflow-hidden my-8 flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between p-5 border-b border-[#1F1F1F] bg-[#121212] shrink-0">
          <div>
            <p className="text-[10px] tracking-[0.2em] text-[#A68B5B] uppercase font-mono">
              Fleet & Resources
            </p>
            <h2
              id="create-equipment-title"
              className="text-lg font-medium text-white flex items-center gap-2 mt-0.5"
            >
              <HardHat className="h-5 w-5 text-[#A68B5B]" />
              Add Equipment Asset
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close modal"
            className="text-[#718096] hover:text-white p-1 rounded hover:bg-[#1A1A1A] transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal Body / Form */}
        <form
          onSubmit={handleSubmit}
          className="overflow-y-auto p-6 space-y-5 flex-1"
        >
          {validationError && (
            <div className="p-3 bg-[#9E534F]/10 border border-[#9E534F]/30 rounded text-[#E8A87C] text-xs flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-[#9E534F]" />
              <span>{validationError}</span>
            </div>
          )}

          {/* Primary Info: Asset Tag & Name */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="eq-asset-tag"
                className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider mb-1.5"
              >
                Asset Tag / Barcode <span className="text-rose-500">*</span>
              </label>
              <input
                id="eq-asset-tag"
                type="text"
                required
                value={assetTag}
                onChange={(e) => setAssetTag(e.target.value)}
                placeholder="e.g. EQ-2024-001"
                className="w-full px-3.5 py-2 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] rounded transition-colors placeholder-[#525252]"
              />
            </div>
            <div>
              <label
                htmlFor="eq-name"
                className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider mb-1.5"
              >
                Asset Name <span className="text-rose-500">*</span>
              </label>
              <input
                id="eq-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Caterpillar 320 Hydraulic Excavator"
                className="w-full px-3.5 py-2 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] rounded transition-colors placeholder-[#525252]"
              />
            </div>
          </div>

          {/* Classification & State */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="eq-category"
                className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider mb-1.5"
              >
                Category <span className="text-rose-500">*</span>
              </label>
              <select
                id="eq-category"
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as EquipmentCategory)
                }
                className="w-full px-3.5 py-2 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] rounded transition-colors"
              >
                {CATEGORIES.map((cat) => (
                  <option
                    key={cat.value}
                    value={cat.value}
                    className="bg-[#171717] text-white"
                  >
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="eq-condition"
                className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider mb-1.5"
              >
                Initial Condition <span className="text-rose-500">*</span>
              </label>
              <select
                id="eq-condition"
                value={condition}
                onChange={(e) =>
                  setCondition(e.target.value as EquipmentCondition)
                }
                className="w-full px-3.5 py-2 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] rounded transition-colors"
              >
                {CONDITIONS.map((cond) => (
                  <option
                    key={cond.value}
                    value={cond.value}
                    className="bg-[#171717] text-white"
                  >
                    {cond.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="eq-status"
                className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider mb-1.5"
              >
                Initial Status <span className="text-rose-500">*</span>
              </label>
              <select
                id="eq-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as EquipmentStatus)}
                className="w-full px-3.5 py-2 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] rounded transition-colors"
              >
                {STATUSES.map((st) => (
                  <option
                    key={st.value}
                    value={st.value}
                    className="bg-[#171717] text-white"
                  >
                    {st.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Model & Manufacturer Details */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="eq-manufacturer"
                className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider mb-1.5"
              >
                Manufacturer
              </label>
              <input
                id="eq-manufacturer"
                type="text"
                value={manufacturer}
                onChange={(e) => setManufacturer(e.target.value)}
                placeholder="e.g. Caterpillar, DeWalt, Ford"
                className="w-full px-3.5 py-2 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] rounded transition-colors placeholder-[#525252]"
              />
            </div>
            <div>
              <label
                htmlFor="eq-model"
                className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider mb-1.5"
              >
                Model
              </label>
              <input
                id="eq-model"
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="e.g. 320D L"
                className="w-full px-3.5 py-2 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] rounded transition-colors placeholder-[#525252]"
              />
            </div>
            <div>
              <label
                htmlFor="eq-serial"
                className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider mb-1.5"
              >
                Serial Number
              </label>
              <input
                id="eq-serial"
                type="text"
                value={serialNumber}
                onChange={(e) => setSerialNumber(e.target.value)}
                placeholder="e.g. CAT0320D0012948"
                className="w-full px-3.5 py-2 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] rounded transition-colors placeholder-[#525252]"
              />
            </div>
          </div>

          {/* Location & Maintenance */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="eq-project"
                className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider mb-1.5"
              >
                Assigned Project
              </label>
              <select
                id="eq-project"
                value={currentProjectId}
                onChange={(e) => setCurrentProjectId(e.target.value)}
                className="w-full px-3.5 py-2 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] rounded transition-colors"
              >
                <option value="" className="bg-[#171717] text-white">
                  Global / Unassigned
                </option>
                {projects.map(
                  (proj: { id: string; name: string; code?: string }) => (
                    <option
                      key={proj.id}
                      value={proj.id}
                      className="bg-[#171717] text-white"
                    >
                      {proj.code ? `[${proj.code}] ` : ""}
                      {proj.name}
                    </option>
                  ),
                )}
              </select>
            </div>

            <div>
              <label
                htmlFor="eq-storage"
                className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider mb-1.5"
              >
                Storage Yard / Bay
              </label>
              <input
                id="eq-storage"
                type="text"
                value={storageLocation}
                onChange={(e) => setStorageLocation(e.target.value)}
                placeholder="e.g. North Yard, Bay 4"
                className="w-full px-3.5 py-2 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] rounded transition-colors placeholder-[#525252]"
              />
            </div>

            <div>
              <label
                htmlFor="eq-maintenance-interval"
                className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider mb-1.5"
              >
                Service Interval (Days)
              </label>
              <input
                id="eq-maintenance-interval"
                type="number"
                min="1"
                value={maintenanceIntervalDays ?? ""}
                onChange={(e) =>
                  setMaintenanceIntervalDays(
                    e.target.value ? parseInt(e.target.value, 10) : undefined,
                  )
                }
                placeholder="e.g. 90"
                className="w-full px-3.5 py-2 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] rounded transition-colors placeholder-[#525252]"
              />
            </div>
          </div>

          {/* Operational Notes */}
          <div>
            <label
              htmlFor="eq-notes"
              className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider mb-1.5"
            >
              Operational Notes / Restrictions
            </label>
            <textarea
              id="eq-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Requires certified operator, annual crane inspection certificate attached..."
              className="w-full px-3.5 py-2 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] rounded transition-colors placeholder-[#525252] resize-none"
            />
          </div>

          {/* Modal Actions */}
          <div className="pt-4 border-t border-[#1F1F1F] flex items-center justify-end gap-3 shrink-0">
            <button
              type="button"
              onClick={handleClose}
              disabled={isSubmitting}
              className="px-4 py-2 border border-[#2E2E2E] text-[#A3A3A3] hover:text-white rounded text-xs font-medium uppercase tracking-wider transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 bg-[#A68B5B] text-[#0A0A0A] hover:bg-[#8A7048] rounded text-xs font-medium uppercase tracking-[0.1em] transition-colors disabled:opacity-50 flex items-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                "Create Asset"
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
