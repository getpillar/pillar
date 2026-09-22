import React, { useState } from "react";
import { X, UserPlus, AlertCircle, Loader2 } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { projectsApi } from "@/lib/api";
import { projectKeys } from "@/lib/query-keys";
import type { CreateLeadInput, LeadSource, LeadStatus } from "@pillar/shared";

export interface CreateLeadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: CreateLeadInput) => Promise<unknown> | void;
  isSubmitting?: boolean;
}

const SOURCES: { value: LeadSource; label: string }[] = [
  { value: "walk_in", label: "Walk-in Site Visit" },
  { value: "website", label: "Website Inquiry" },
  { value: "referral", label: "Client Referral" },
  { value: "google_ads", label: "Google Search Ads" },
  { value: "facebook", label: "Facebook Campaign" },
  { value: "instagram", label: "Instagram Campaign" },
  { value: "magicbricks", label: "MagicBricks Portal" },
  { value: "99acres", label: "99acres Portal" },
  { value: "housing", label: "Housing.com" },
];

const STATUSES: { value: LeadStatus; label: string }[] = [
  { value: "new", label: "New Prospect" },
  { value: "contacted", label: "Initial Contact Made" },
  { value: "qualified", label: "Qualified Buyer" },
  { value: "site_visit", label: "Site Visit Scheduled" },
  { value: "negotiation", label: "In Negotiation" },
];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function CreateLeadModal({
  isOpen,
  onClose,
  onSubmit,
  isSubmitting = false,
}: CreateLeadModalProps) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [source, setSource] = useState<LeadSource>("walk_in");
  const [status, setStatus] = useState<LeadStatus>("new");
  const [interestedUnitType, setInterestedUnitType] = useState("");
  const [budget, setBudget] = useState<number | undefined>(undefined);
  const [projectId, setProjectId] = useState<string>("");
  const [notes, setNotes] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);

  // Fetch active projects for linking lead to a development
  const { data: projectsData } = useQuery({
    queryKey: projectKeys.all,
    queryFn: () => projectsApi.list().then((res) => res.data),
    enabled: isOpen,
  });

  const projects = projectsData?.data?.items || [];

  if (!isOpen) return null;

  const resetForm = () => {
    setName("");
    setEmail("");
    setPhone("");
    setSource("walk_in");
    setStatus("new");
    setInterestedUnitType("");
    setBudget(undefined);
    setProjectId("");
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

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const trimmedPhone = phone.trim();

    if (!trimmedName) {
      setValidationError("Lead name is required.");
      return;
    }

    if (trimmedEmail && !EMAIL_REGEX.test(trimmedEmail)) {
      setValidationError("Please enter a valid email address.");
      return;
    }

    if (trimmedPhone && trimmedPhone.length < 5) {
      setValidationError("Phone number must be at least 5 digits.");
      return;
    }

    if (budget !== undefined && (isNaN(budget) || budget <= 0)) {
      setValidationError("Budget must be a positive number.");
      return;
    }

    const payload: CreateLeadInput = {
      name: trimmedName,
      email: trimmedEmail || undefined,
      phone: trimmedPhone || undefined,
      source,
      status,
      interestedUnitType: interestedUnitType.trim() || undefined,
      budget: budget ? Number(budget) : undefined,
      projectId: projectId || undefined,
      notes: notes.trim() || undefined,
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
      aria-labelledby="create-lead-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto"
    >
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-xl overflow-hidden my-8 flex flex-col max-h-[90vh] border border-gray-100">
        {/* Modal Header */}
        <div className="flex items-center justify-between p-5 border-b border-gray-100 bg-gray-50/50 shrink-0">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
              Sales & CRM
            </p>
            <h2
              id="create-lead-title"
              className="text-lg font-bold text-gray-900 flex items-center gap-2 mt-0.5"
            >
              <UserPlus className="h-5 w-5 text-indigo-600" />
              Add New Lead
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

        {/* Modal Form Body */}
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

          {/* Lead Name */}
          <div>
            <label
              htmlFor="lead-name"
              className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1"
            >
              Full Name <span className="text-red-500">*</span>
            </label>
            <input
              id="lead-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Eleanor Vance"
              className="w-full px-3.5 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all placeholder-gray-400"
            />
          </div>

          {/* Contact Details: Email & Phone */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="lead-email"
                className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1"
              >
                Email Address
              </label>
              <input
                id="lead-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="e.g. eleanor@example.com"
                className="w-full px-3.5 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all placeholder-gray-400"
              />
            </div>

            <div>
              <label
                htmlFor="lead-phone"
                className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1"
              >
                Phone Number
              </label>
              <input
                id="lead-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g. +1 555-0199"
                className="w-full px-3.5 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all placeholder-gray-400"
              />
            </div>
          </div>

          {/* Acquisition Source & Initial Pipeline Status */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="lead-source"
                className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1"
              >
                Lead Source
              </label>
              <select
                id="lead-source"
                value={source}
                onChange={(e) => setSource(e.target.value as LeadSource)}
                className="w-full px-3.5 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent bg-white transition-all"
              >
                {SOURCES.map((src) => (
                  <option key={src.value} value={src.value}>
                    {src.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="lead-status"
                className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1"
              >
                Pipeline Status
              </label>
              <select
                id="lead-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as LeadStatus)}
                className="w-full px-3.5 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent bg-white transition-all"
              >
                {STATUSES.map((st) => (
                  <option key={st.value} value={st.value}>
                    {st.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Property Project & Unit Interest */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="lead-project"
                className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1"
              >
                Target Project / Development
              </label>
              <select
                id="lead-project"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full px-3.5 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent bg-white transition-all"
              >
                <option value="">Any Project / Unassigned</option>
                {projects.map(
                  (proj: { id: string; name: string; code?: string }) => (
                    <option key={proj.id} value={proj.id}>
                      {proj.code ? `[${proj.code}] ` : ""}
                      {proj.name}
                    </option>
                  ),
                )}
              </select>
            </div>

            <div>
              <label
                htmlFor="lead-unit-type"
                className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1"
              >
                Interested Unit Type
              </label>
              <input
                id="lead-unit-type"
                type="text"
                value={interestedUnitType}
                onChange={(e) => setInterestedUnitType(e.target.value)}
                placeholder="e.g. 2BHK Corner, Penthouse"
                className="w-full px-3.5 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all placeholder-gray-400"
              />
            </div>
          </div>

          {/* Budget */}
          <div>
            <label
              htmlFor="lead-budget"
              className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1"
            >
              Estimated Budget ($)
            </label>
            <input
              id="lead-budget"
              type="number"
              min="1"
              step="any"
              value={budget ?? ""}
              onChange={(e) =>
                setBudget(
                  e.target.value ? parseFloat(e.target.value) : undefined,
                )
              }
              placeholder="e.g. 750000"
              className="w-full px-3.5 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all placeholder-gray-400"
            />
          </div>

          {/* Notes */}
          <div>
            <label
              htmlFor="lead-notes"
              className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1"
            >
              Requirements & Notes
            </label>
            <textarea
              id="lead-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Inquired about high-floor units facing south; wants floor plans sent via email."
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
                "Create Lead"
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
