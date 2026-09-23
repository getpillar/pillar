import React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { materialsApi } from "@/lib/api";
import { inventoryKeys } from "@/lib/query-keys";
import type { CreateMaterialTransactionInput } from "@pillar/shared";
import { toast } from "sonner";
import { getErrorMessage } from "@/lib/utils";

interface TransactionFormProps {
  materialId: string;
  projectId: string;
  onSuccess?: () => void;
  onCancel: () => void;
}

export const TransactionForm: React.FC<TransactionFormProps> = ({
  materialId,
  projectId,
  onSuccess,
  onCancel,
}) => {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: (data: CreateMaterialTransactionInput) =>
      materialsApi.logTransaction({ id: materialId, data }),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: inventoryKeys.material(materialId),
      });
      queryClient.invalidateQueries({
        queryKey: inventoryKeys.materials(projectId),
      });
      queryClient.invalidateQueries({
        queryKey: inventoryKeys.summary(projectId),
      });
      toast.success("Material transaction logged successfully");
      if (onSuccess) onSuccess();
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, "Failed to log transaction"));
    },
  });

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);

    const payload: CreateMaterialTransactionInput = {
      materialItemId: materialId,
      transactionType: formData.get(
        "transactionType",
      ) as CreateMaterialTransactionInput["transactionType"],
      quantity: Number(formData.get("quantity")),
      referenceNumber: (formData.get("referenceNumber") as string) || undefined,
      location: (formData.get("location") as string) || undefined,
      taskDescription: (formData.get("taskDescription") as string) || undefined,
      notes: (formData.get("notes") as string) || undefined,
    };

    mutation.mutate(payload);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="block text-sm font-medium text-gray-300 mb-1">
          Transaction Type *
        </label>
        <select
          name="transactionType"
          required
          className="w-full bg-[#1A1A1A] border border-[#333] text-white px-3 py-2 rounded focus:outline-none focus:border-[#A68B5B]"
        >
          <option value="delivery">Delivery (Inbound)</option>
          <option value="usage">Usage (Outbound)</option>
          <option value="waste">Waste/Scrap (Outbound)</option>
          <option value="return">Return to Vendor (Outbound)</option>
          <option value="adjustment">Manual Adjustment</option>
          <option value="transfer">Transfer to Project (Outbound)</option>
        </select>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-300 mb-1">
          Quantity *
        </label>
        <input
          type="number"
          name="quantity"
          step="0.01"
          min="0.01"
          required
          className="w-full bg-[#1A1A1A] border border-[#333] text-white px-3 py-2 rounded focus:outline-none focus:border-[#A68B5B]"
          placeholder="e.g. 50"
        />
        <p className="text-xs text-gray-500 mt-1">
          Enter a positive number. Outbound types will automatically subtract
          from stock.
        </p>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-300 mb-1">
          Reference Number
        </label>
        <input
          type="text"
          name="referenceNumber"
          className="w-full bg-[#1A1A1A] border border-[#333] text-white px-3 py-2 rounded focus:outline-none focus:border-[#A68B5B]"
          placeholder="PO Number, Ticket ID, etc."
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-300 mb-1">
          Location / Context
        </label>
        <input
          type="text"
          name="location"
          className="w-full bg-[#1A1A1A] border border-[#333] text-white px-3 py-2 rounded focus:outline-none focus:border-[#A68B5B]"
          placeholder="e.g. Floor 2 West Wing"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-300 mb-1">
          Notes
        </label>
        <textarea
          name="notes"
          rows={3}
          className="w-full bg-[#1A1A1A] border border-[#333] text-white px-3 py-2 rounded focus:outline-none focus:border-[#A68B5B]"
          placeholder="Any additional details..."
        />
      </div>

      <div className="flex justify-end gap-3 pt-4 border-t border-[#1A1A1A]">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 bg-transparent border border-[#333] text-white rounded hover:bg-[#1A1A1A] transition-colors text-sm font-medium"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={mutation.isPending}
          className="px-4 py-2 bg-[#A68B5B] text-black rounded hover:bg-[#8A7048] transition-colors text-sm font-medium disabled:opacity-50"
        >
          {mutation.isPending ? "Saving..." : "Log Transaction"}
        </button>
      </div>
    </form>
  );
};
