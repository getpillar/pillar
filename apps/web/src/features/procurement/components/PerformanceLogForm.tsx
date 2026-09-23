import React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { vendorRiskApi } from "@/lib/api";
import { procurementKeys } from "@/lib/query-keys";
import type {
  CreateVendorPerformanceLogInput,
  PerformanceCategory,
} from "@pillar/shared";
import { toast } from "sonner";
import { getErrorMessage } from "@/lib/utils";

interface PerformanceLogFormProps {
  vendorId: string;
  onSuccess?: () => void;
  onCancel: () => void;
}

const CATEGORIES: {
  value: PerformanceCategory;
  label: string;
  group: string;
}[] = [
  { group: "Delivery", value: "delivery_on_time", label: "On Time" },
  { group: "Delivery", value: "delivery_early", label: "Early" },
  { group: "Delivery", value: "delivery_late", label: "Late" },
  {
    group: "Delivery",
    value: "delivery_incomplete",
    label: "Incomplete / Short",
  },
  { group: "Quality", value: "quality_pass", label: "Pass" },
  { group: "Quality", value: "quality_fail", label: "Fail" },
  { group: "Quality", value: "quality_incident", label: "Incident / Defect" },
  { group: "Pricing", value: "price_competitive", label: "Competitive" },
  { group: "Pricing", value: "price_above_market", label: "Above Market" },
  { group: "Pricing", value: "price_below_market", label: "Below Market" },
  {
    group: "Communication",
    value: "communication_responsive",
    label: "Responsive",
  },
  {
    group: "Communication",
    value: "communication_unresponsive",
    label: "Unresponsive",
  },
];

// Default scores for each category — reduce cognitive load for field workers
const DEFAULT_SCORES: Record<PerformanceCategory, number> = {
  delivery_on_time: 100,
  delivery_early: 90,
  delivery_late: 30,
  delivery_incomplete: 20,
  quality_pass: 100,
  quality_fail: 10,
  quality_incident: 20,
  price_competitive: 90,
  price_above_market: 40,
  price_below_market: 100,
  communication_responsive: 100,
  communication_unresponsive: 20,
};

export const PerformanceLogForm: React.FC<PerformanceLogFormProps> = ({
  vendorId,
  onSuccess,
  onCancel,
}) => {
  const queryClient = useQueryClient();
  const [selectedCategory, setSelectedCategory] =
    React.useState<PerformanceCategory>("delivery_on_time");

  const mutation = useMutation({
    mutationFn: (data: Omit<CreateVendorPerformanceLogInput, "vendorId">) =>
      vendorRiskApi.createLog(vendorId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: procurementKeys.vendorLogs(vendorId),
      });
      queryClient.invalidateQueries({
        queryKey: procurementKeys.vendorProfile(vendorId),
      });
      queryClient.invalidateQueries({
        queryKey: procurementKeys.vendorLeaderboard(),
      });
      toast.success("Vendor performance logged successfully");
      if (onSuccess) onSuccess();
    },
    onError: (err: unknown) => {
      toast.error(getErrorMessage(err, "Failed to log event"));
    },
  });

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    mutation.mutate({
      category: selectedCategory,
      score: Number(fd.get("score")),
      weight: Number(fd.get("weight") || 1),
      notes: (fd.get("notes") as string) || undefined,
      daysVariance: fd.get("daysVariance")
        ? Number(fd.get("daysVariance"))
        : undefined,
      purchaseOrderId: (fd.get("purchaseOrderId") as string) || undefined,
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Category */}
      <div>
        <label className="block text-sm font-medium text-gray-300 mb-1">
          Event Category *
        </label>
        <select
          name="category"
          value={selectedCategory}
          onChange={(e) =>
            setSelectedCategory(e.target.value as PerformanceCategory)
          }
          className="w-full bg-[#1A1A1A] border border-[#333] text-white px-3 py-2 rounded focus:outline-none focus:border-[#A68B5B] text-sm"
        >
          {["Delivery", "Quality", "Pricing", "Communication"].map((group) => (
            <optgroup key={group} label={group}>
              {CATEGORIES.filter((c) => c.group === group).map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>

      {/* Score */}
      <div>
        <label className="block text-sm font-medium text-gray-300 mb-1">
          Score (0–100) *
          <span className="ml-2 text-xs text-gray-500">
            {/* eslint-disable-next-line security/detect-object-injection */}
            Suggested: {DEFAULT_SCORES[selectedCategory]}
          </span>
        </label>
        <input
          name="score"
          type="number"
          min={0}
          max={100}
          // eslint-disable-next-line security/detect-object-injection
          defaultValue={DEFAULT_SCORES[selectedCategory]}
          required
          key={selectedCategory} // reset value when category changes
          className="w-full bg-[#1A1A1A] border border-[#333] text-white px-3 py-2 rounded focus:outline-none focus:border-[#A68B5B] text-sm"
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        {/* Weight */}
        <div>
          <label className="block text-sm font-medium text-gray-300 mb-1">
            Weight
          </label>
          <select
            name="weight"
            defaultValue="1"
            className="w-full bg-[#1A1A1A] border border-[#333] text-white px-3 py-2 rounded focus:outline-none focus:border-[#A68B5B] text-sm"
          >
            <option value="0.5">0.5 — Minor</option>
            <option value="1">1.0 — Standard</option>
            <option value="1.5">1.5 — Important</option>
            <option value="2">2.0 — Critical</option>
          </select>
        </div>

        {/* Days Variance (only meaningful for delivery) */}
        {selectedCategory.startsWith("delivery_") && (
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">
              Days Variance
            </label>
            <input
              name="daysVariance"
              type="number"
              placeholder="+3 late / -2 early"
              className="w-full bg-[#1A1A1A] border border-[#333] text-white px-3 py-2 rounded focus:outline-none focus:border-[#A68B5B] text-sm"
            />
          </div>
        )}
      </div>

      {/* PO reference */}
      <div>
        <label className="block text-sm font-medium text-gray-300 mb-1">
          PO Reference (optional)
        </label>
        <input
          name="purchaseOrderId"
          type="text"
          placeholder="Purchase Order UUID"
          className="w-full bg-[#1A1A1A] border border-[#333] text-white px-3 py-2 rounded focus:outline-none focus:border-[#A68B5B] text-sm"
        />
      </div>

      {/* Notes */}
      <div>
        <label className="block text-sm font-medium text-gray-300 mb-1">
          Notes
        </label>
        <textarea
          name="notes"
          rows={2}
          className="w-full bg-[#1A1A1A] border border-[#333] text-white px-3 py-2 rounded focus:outline-none focus:border-[#A68B5B] text-sm"
          placeholder="Any additional context..."
        />
      </div>

      <div className="flex justify-end gap-3 pt-4 border-t border-[#1A1A1A]">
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
          {mutation.isPending ? "Saving..." : "Log Event"}
        </button>
      </div>
    </form>
  );
};
