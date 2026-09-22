import React, { useState } from "react";
import { X, MessageSquarePlus, AlertCircle, Loader2 } from "lucide-react";
import type { CreateLeadActivityInput } from "@pillar/shared";

export interface LogActivityModalProps {
  leadId: string;
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: CreateLeadActivityInput) => Promise<unknown> | void;
  isSubmitting?: boolean;
}

type ActivityType =
  | "call"
  | "email"
  | "whatsapp"
  | "sms"
  | "site_visit"
  | "note";

const ACTIVITY_TYPES: {
  value: ActivityType;
  label: string;
  description: string;
}[] = [
  {
    value: "call",
    label: "Phone Call",
    description: "Inbound or outbound phone discussion",
  },
  {
    value: "email",
    label: "Email",
    description: "Email correspondence or quote sent",
  },
  {
    value: "whatsapp",
    label: "WhatsApp",
    description: "Instant message chat / media shared",
  },
  {
    value: "sms",
    label: "SMS",
    description: "Text message notification or reminder",
  },
  {
    value: "site_visit",
    label: "Site Visit",
    description: "In-person property walkthrough or model flat tour",
  },
  {
    value: "note",
    label: "Internal Note",
    description: "Observation, requirement update, or team note",
  },
];

export function LogActivityModal({
  isOpen,
  onClose,
  onSubmit,
  isSubmitting = false,
}: LogActivityModalProps) {
  const [type, setType] = useState<ActivityType>("call");
  const [summary, setSummary] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);

  if (!isOpen) return null;

  const resetForm = () => {
    setType("call");
    setSummary("");
    setValidationError(null);
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    const trimmedSummary = summary.trim();
    if (!trimmedSummary) {
      setValidationError("Activity summary is required.");
      return;
    }

    const payload: CreateLeadActivityInput = {
      type,
      summary: trimmedSummary,
    };

    try {
      await onSubmit(payload);
      resetForm();
    } catch {
      // Handled by parent mutation toast
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="log-activity-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto"
    >
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg overflow-hidden my-8 flex flex-col max-h-[90vh] border border-gray-100">
        {/* Modal Header */}
        <div className="flex items-center justify-between p-5 border-b border-gray-100 bg-gray-50/50 shrink-0">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
              Customer Touchpoint
            </p>
            <h2
              id="log-activity-title"
              className="text-lg font-bold text-gray-900 flex items-center gap-2 mt-0.5"
            >
              <MessageSquarePlus className="h-5 w-5 text-indigo-600" />
              Log Lead Activity
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close modal"
            className="text-gray-400 hover:text-gray-600 p-1.5 rounded-lg hover:bg-gray-100 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal Form */}
        <form
          noValidate
          onSubmit={handleSubmit}
          className="overflow-y-auto p-6 space-y-4 flex-1"
        >
          {validationError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-xs flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
              <span>{validationError}</span>
            </div>
          )}

          {/* Activity Type Selection */}
          <div>
            <label
              htmlFor="activity-type"
              className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1"
            >
              Interaction Type <span className="text-red-500">*</span>
            </label>
            <select
              id="activity-type"
              value={type}
              onChange={(e) => setType(e.target.value as ActivityType)}
              className="w-full px-3.5 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent bg-white transition-all"
            >
              {ACTIVITY_TYPES.map((act) => (
                <option key={act.value} value={act.value}>
                  {act.label} — {act.description}
                </option>
              ))}
            </select>
          </div>

          {/* Interaction Summary */}
          <div>
            <label
              htmlFor="activity-summary"
              className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1"
            >
              Activity Details & Outcomes{" "}
              <span className="text-red-500">*</span>
            </label>
            <textarea
              id="activity-summary"
              rows={4}
              required
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="e.g. Conducted a 15-minute phone call to review floor plans. Client requested pricing details for the penthouse unit with parking."
              className="w-full px-3.5 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all placeholder-gray-400 resize-none"
            />
          </div>

          {/* Modal Actions */}
          <div className="pt-4 border-t border-gray-100 flex items-center justify-end gap-3 shrink-0">
            <button
              type="button"
              onClick={handleClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 rounded-lg transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium transition-colors disabled:opacity-50 flex items-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                "Log Activity"
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
