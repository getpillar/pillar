import React, { useState } from "react";
import { X, CheckCircle } from "lucide-react";
import { useCreateBooking } from "@/features/crm/hooks/useCrm";
import type { CreateBookingInput } from "@pillar/shared";

export interface BookingFormDialogProps {
  leadId: string;
  isOpen: boolean;
  onClose: () => void;
  initialAgreementValue?: number;
}

export function BookingFormDialog({
  leadId,
  isOpen,
  onClose,
  initialAgreementValue,
}: BookingFormDialogProps) {
  const [formData, setFormData] = useState<Partial<CreateBookingInput>>({
    leadId,
    agreementValue: initialAgreementValue || 0,
    bookingAmount: 0,
    unitId: "", // In a real app, this would use a unit selector dropdown fetching from /properties/units
  });

  const { mutate: createBooking, isPending } = useCreateBooking();

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.unitId) return;

    createBooking(formData as CreateBookingInput, {
      onSuccess: () => onClose(),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-xl shadow-lg w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between p-4 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">Convert to Booking</h2>
          <button
            onClick={onClose}
            className="p-1 text-gray-400 hover:text-gray-600 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form noValidate onSubmit={handleSubmit} className="p-4 space-y-4">
          <div>
            <label
              htmlFor="booking-unit-id"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              Unit ID
            </label>
            <input
              id="booking-unit-id"
              type="text"
              required
              value={formData.unitId}
              onChange={(e) =>
                setFormData({ ...formData, unitId: e.target.value })
              }
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              placeholder="UUID of the unit..."
            />
          </div>

          <div>
            <label
              htmlFor="booking-agreement-val"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              Agreement Value ($)
            </label>
            <input
              id="booking-agreement-val"
              type="number"
              required
              min={1}
              value={formData.agreementValue || ""}
              onChange={(e) =>
                setFormData({
                  ...formData,
                  agreementValue: Number(e.target.value),
                })
              }
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label
              htmlFor="booking-amount-rec"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              Booking Amount Received ($)
            </label>
            <input
              id="booking-amount-rec"
              type="number"
              required
              min={0}
              value={formData.bookingAmount || ""}
              onChange={(e) =>
                setFormData({
                  ...formData,
                  bookingAmount: Number(e.target.value),
                })
              }
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="pt-4 flex justify-end gap-3 border-t border-gray-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending || !formData.unitId}
              className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg flex items-center gap-2 disabled:opacity-50"
            >
              <CheckCircle className="w-4 h-4" />
              {isPending ? "Processing..." : "Confirm Booking"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
