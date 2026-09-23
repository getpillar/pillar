import React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { fuelMileageApi } from "@/lib/api";
import { equipmentKeys } from "@/lib/query-keys";
import type { CreateFuelLogInput } from "@pillar/shared";
import { EMISSION_FACTORS } from "@pillar/shared";
import { toast } from "sonner";
import { getErrorMessage } from "@/lib/utils";

interface FuelLogFormProps {
  equipmentId: string;
  projectId?: string;
  onSuccess?: () => void;
  onCancel: () => void;
}

const INPUT_CLS =
  "w-full bg-[#1A1A1A] border border-[#333] text-white px-3 py-2 rounded text-sm focus:outline-none focus:border-[#A68B5B] placeholder:text-gray-600";
const LABEL_CLS = "block text-sm font-medium text-gray-300 mb-1";

export const FuelLogForm: React.FC<FuelLogFormProps> = ({
  equipmentId,
  projectId,
  onSuccess,
  onCancel,
}) => {
  const queryClient = useQueryClient();
  const [fuelType, setFuelType] = React.useState<string>("diesel");
  const [gallons, setGallons] = React.useState<string>("");

  const estimatedCo2 =
    gallons && !isNaN(parseFloat(gallons))
      ? (
          parseFloat(gallons) *
          (EMISSION_FACTORS[fuelType as keyof typeof EMISSION_FACTORS] ?? 0)
        ).toFixed(1)
      : null;

  const mutation = useMutation({
    mutationFn: (data: CreateFuelLogInput) =>
      fuelMileageApi.createFuelLog(data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: equipmentKeys.fuelLogs(equipmentId),
      });
      queryClient.invalidateQueries({
        queryKey: equipmentKeys.fuelSummary(equipmentId),
      });
      toast.success("Fuel log saved successfully");
      if (onSuccess) onSuccess();
    },
    onError: (err: unknown) => {
      toast.error(getErrorMessage(err, "Failed to save fuel log"));
    },
  });

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const cost = fd.get("totalCost") as string;
    const cpg = fd.get("costPerGallon") as string;
    const meter = fd.get("meterReading") as string;

    mutation.mutate({
      equipmentId,
      projectId: projectId || undefined,
      fuelDate: fd.get("fuelDate") as string,
      fuelType: fuelType as CreateFuelLogInput["fuelType"],
      gallons: parseFloat(fd.get("gallons") as string),
      costPerGallon: cpg ? parseFloat(cpg) : undefined,
      totalCost: cost ? parseFloat(cost) : undefined,
      receiptUrl: (fd.get("receiptUrl") as string) || undefined,
      meterReading: meter ? parseFloat(meter) : undefined,
      meterUnit: (fd.get("meterUnit") as "hours" | "miles") || undefined,
      fuelSource:
        (fd.get("fuelSource") as CreateFuelLogInput["fuelSource"]) ?? "on_site",
      vendorName: (fd.get("vendorName") as string) || undefined,
      notes: (fd.get("notes") as string) || undefined,
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className={LABEL_CLS}>Fuel Date *</label>
          <input
            name="fuelDate"
            type="date"
            required
            defaultValue={new Date().toISOString().slice(0, 10)}
            className={INPUT_CLS}
          />
        </div>
        <div>
          <label className={LABEL_CLS}>Fuel Type *</label>
          <select
            name="fuelType"
            value={fuelType}
            onChange={(e) => setFuelType(e.target.value)}
            className={INPUT_CLS}
          >
            <option value="diesel">Diesel</option>
            <option value="gasoline">Gasoline</option>
            <option value="propane">Propane</option>
            <option value="electric">Electric (kWh)</option>
            <option value="hybrid">Hybrid</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className={LABEL_CLS}>Gallons *</label>
          <input
            name="gallons"
            type="number"
            step="0.01"
            min="0"
            required
            placeholder="e.g. 50.00"
            value={gallons}
            onChange={(e) => setGallons(e.target.value)}
            className={INPUT_CLS}
          />
          {estimatedCo2 && (
            <p className="text-xs text-red-400 mt-1">
              ≈ {estimatedCo2} lbs CO₂ (EPA estimate)
            </p>
          )}
        </div>
        <div>
          <label className={LABEL_CLS}>Fuel Source</label>
          <select name="fuelSource" className={INPUT_CLS}>
            <option value="on_site">On Site</option>
            <option value="gas_station">Gas Station</option>
            <option value="mobile_fueling">Mobile Fueling</option>
            <option value="bulk_delivery">Bulk Delivery</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className={LABEL_CLS}>Cost / Gallon ($)</label>
          <input
            name="costPerGallon"
            type="number"
            step="0.001"
            min="0"
            placeholder="e.g. 4.299"
            className={INPUT_CLS}
          />
        </div>
        <div>
          <label className={LABEL_CLS}>Total Cost ($)</label>
          <input
            name="totalCost"
            type="number"
            step="0.01"
            min="0"
            placeholder="e.g. 215.00"
            className={INPUT_CLS}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className={LABEL_CLS}>Meter Reading</label>
          <input
            name="meterReading"
            type="number"
            step="0.1"
            min="0"
            placeholder="e.g. 1250"
            className={INPUT_CLS}
          />
        </div>
        <div>
          <label className={LABEL_CLS}>Meter Unit</label>
          <select name="meterUnit" className={INPUT_CLS}>
            <option value="">— none —</option>
            <option value="hours">Hours</option>
            <option value="miles">Miles</option>
          </select>
        </div>
      </div>

      <div>
        <label className={LABEL_CLS}>Vendor / Station Name</label>
        <input
          name="vendorName"
          type="text"
          placeholder="e.g. Love's Travel Stop"
          className={INPUT_CLS}
        />
      </div>

      <div>
        <label className={LABEL_CLS}>Receipt URL</label>
        <input
          name="receiptUrl"
          type="url"
          placeholder="https://..."
          className={INPUT_CLS}
        />
      </div>

      <div>
        <label className={LABEL_CLS}>Notes</label>
        <textarea
          name="notes"
          rows={2}
          className={INPUT_CLS}
          placeholder="Any additional context..."
        />
      </div>

      <div className="flex justify-end gap-3 pt-3 border-t border-[#1A1A1A]">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 border border-[#333] text-white rounded hover:bg-[#1A1A1A] transition-colors text-sm font-medium"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={mutation.isPending}
          className="px-4 py-2 bg-[#A68B5B] text-black rounded hover:bg-[#8A7048] transition-colors text-sm font-medium disabled:opacity-50"
        >
          {mutation.isPending ? "Saving..." : "Log Fuel"}
        </button>
      </div>
    </form>
  );
};
