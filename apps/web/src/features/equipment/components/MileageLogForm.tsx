import React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { fuelMileageApi } from "@/lib/api";
import { equipmentKeys } from "@/lib/query-keys";
import type { CreateMileageLogInput } from "@pillar/shared";
import { DEFAULT_IRS_RATE } from "@pillar/shared";
import { toast } from "sonner";
import { getErrorMessage } from "@/lib/utils";

interface MileageLogFormProps {
  equipmentId: string;
  projectId?: string;
  onSuccess?: () => void;
  onCancel: () => void;
}

const INPUT_CLS =
  "w-full bg-[#1A1A1A] border border-[#333] text-white px-3 py-2 rounded text-sm focus:outline-none focus:border-[#A68B5B] placeholder:text-gray-600";
const LABEL_CLS = "block text-sm font-medium text-gray-300 mb-1";

export const MileageLogForm: React.FC<MileageLogFormProps> = ({
  equipmentId,
  projectId,
  onSuccess,
  onCancel,
}) => {
  const queryClient = useQueryClient();
  const [odomStart, setOdomStart] = React.useState<string>("");
  const [odomEnd, setOdomEnd] = React.useState<string>("");
  const [tripType, setTripType] = React.useState<string>("business");
  const irsRate = DEFAULT_IRS_RATE;

  const totalMiles =
    odomStart &&
    odomEnd &&
    !isNaN(parseFloat(odomStart)) &&
    !isNaN(parseFloat(odomEnd))
      ? Math.max(0, parseFloat(odomEnd) - parseFloat(odomStart))
      : null;

  const deduction =
    totalMiles !== null && tripType === "business"
      ? (totalMiles * irsRate).toFixed(2)
      : null;

  const mutation = useMutation({
    mutationFn: (data: CreateMileageLogInput) =>
      fuelMileageApi.createMileageLog(data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: equipmentKeys.mileageLogs(equipmentId),
      });
      queryClient.invalidateQueries({
        queryKey: equipmentKeys.mileageSummary(),
      });
      toast.success("Mileage log saved successfully");
      if (onSuccess) onSuccess();
    },
    onError: (err: unknown) => {
      toast.error(getErrorMessage(err, "Failed to save mileage log"));
    },
  });

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    mutation.mutate({
      equipmentId,
      projectId: projectId || undefined,
      tripDate: fd.get("tripDate") as string,
      purpose: fd.get("purpose") as string,
      odometerStart: parseFloat(fd.get("odometerStart") as string),
      odometerEnd: parseFloat(fd.get("odometerEnd") as string),
      fromLocation: (fd.get("fromLocation") as string) || undefined,
      toLocation: (fd.get("toLocation") as string) || undefined,
      isRoundTrip: fd.get("isRoundTrip") === "on",
      irsRate,
      tripType:
        (fd.get("tripType") as CreateMileageLogInput["tripType"]) ?? "business",
      notes: (fd.get("notes") as string) || undefined,
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className={LABEL_CLS}>Trip Date *</label>
          <input
            name="tripDate"
            type="date"
            required
            defaultValue={new Date().toISOString().slice(0, 10)}
            className={INPUT_CLS}
          />
        </div>
        <div>
          <label className={LABEL_CLS}>Trip Type *</label>
          <select
            name="tripType"
            value={tripType}
            onChange={(e) => setTripType(e.target.value)}
            className={INPUT_CLS}
          >
            <option value="business">Business (deductible)</option>
            <option value="commute">Commute</option>
            <option value="personal">Personal</option>
          </select>
        </div>
      </div>

      <div>
        <label className={LABEL_CLS}>Purpose / Description *</label>
        <input
          name="purpose"
          type="text"
          required
          placeholder="e.g. Site visit to Project Alpha"
          className={INPUT_CLS}
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className={LABEL_CLS}>Odometer Start (miles) *</label>
          <input
            name="odometerStart"
            type="number"
            step="0.1"
            min="0"
            required
            placeholder="e.g. 45200.0"
            value={odomStart}
            onChange={(e) => setOdomStart(e.target.value)}
            className={INPUT_CLS}
          />
        </div>
        <div>
          <label className={LABEL_CLS}>Odometer End (miles) *</label>
          <input
            name="odometerEnd"
            type="number"
            step="0.1"
            min="0"
            required
            placeholder="e.g. 45347.5"
            value={odomEnd}
            onChange={(e) => setOdomEnd(e.target.value)}
            className={INPUT_CLS}
          />
        </div>
      </div>

      {/* Live calculation preview */}
      {totalMiles !== null && totalMiles > 0 && (
        <div className="bg-[#111] border border-[#1A1A1A] rounded p-3 text-sm space-y-1">
          <div className="flex justify-between">
            <span className="text-gray-400">Total Miles</span>
            <span className="text-white font-medium">
              {totalMiles.toFixed(1)} mi
            </span>
          </div>
          {deduction && (
            <div className="flex justify-between">
              <span className="text-gray-400">
                IRS Deduction @ ${irsRate}/mi
              </span>
              <span className="text-green-400 font-medium">${deduction}</span>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className={LABEL_CLS}>From Location</label>
          <input
            name="fromLocation"
            type="text"
            placeholder="e.g. Office"
            className={INPUT_CLS}
          />
        </div>
        <div>
          <label className={LABEL_CLS}>To Location</label>
          <input
            name="toLocation"
            type="text"
            placeholder="e.g. Job Site"
            className={INPUT_CLS}
          />
        </div>
      </div>

      <div className="flex items-center gap-2">
        <input
          name="isRoundTrip"
          id="isRoundTrip"
          type="checkbox"
          className="w-4 h-4 accent-[#A68B5B]"
        />
        <label htmlFor="isRoundTrip" className="text-sm text-gray-300">
          Round trip
        </label>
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
          {mutation.isPending ? "Saving..." : "Log Trip"}
        </button>
      </div>
    </form>
  );
};
