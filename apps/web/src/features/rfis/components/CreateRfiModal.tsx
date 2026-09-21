import { useState } from "react";
import { X, FileQuestion, AlertCircle, DollarSign, Clock } from "lucide-react";
import type { RfiPriority, BallInCourt } from "@pillar/shared";

export type CreateRfiFormData = {
  projectId: string;
  subject: string;
  question: string;
  suggestedAnswer?: string;
  drawingRef?: string;
  specSection?: string;
  location?: string;
  priority?: RfiPriority;
  ballInCourt?: BallInCourt;
  dateRequired: string; // ISO string
  costImpact?: boolean;
  scheduleImpact?: boolean;
  costAmount?: number;
  scheduleDays?: number;
  impactNotes?: string;
};

interface CreateRfiModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: CreateRfiFormData) => Promise<unknown>;
  projectId: string;
  isSubmitting?: boolean;
}

const PRIORITIES: { value: RfiPriority; label: string }[] = [
  { value: "low", label: "Low" },
  { value: "normal", label: "Normal" },
  { value: "high", label: "High" },
  { value: "urgent", label: "Urgent" },
];

const BALL_IN_COURT_OPTIONS: { value: BallInCourt; label: string }[] = [
  { value: "architect", label: "Architect" },
  { value: "engineer", label: "Engineer" },
  { value: "contractor", label: "Contractor" },
  { value: "owner", label: "Owner" },
  { value: "consultant", label: "Consultant" },
];

export function CreateRfiModal({
  isOpen,
  onClose,
  onSubmit,
  projectId,
  isSubmitting = false,
}: CreateRfiModalProps) {
  // Default dateRequired: 7 days from today
  const defaultDueDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    .toISOString()
    .split("T")[0];

  const [subject, setSubject] = useState("");
  const [question, setQuestion] = useState("");
  const [suggestedAnswer, setSuggestedAnswer] = useState("");
  const [specSection, setSpecSection] = useState("");
  const [drawingRef, setDrawingRef] = useState("");
  const [location, setLocation] = useState("");
  const [priority, setPriority] = useState<RfiPriority>("normal");
  const [ballInCourt, setBallInCourt] = useState<BallInCourt>("architect");
  const [dateRequired, setDateRequired] = useState(defaultDueDate);

  const [costImpact, setCostImpact] = useState(false);
  const [scheduleImpact, setScheduleImpact] = useState(false);
  const [costAmount, setCostAmount] = useState<string>("");
  const [scheduleDays, setScheduleDays] = useState<string>("");
  const [impactNotes, setImpactNotes] = useState("");

  const [validationError, setValidationError] = useState<string | null>(null);

  if (!isOpen) return null;

  const resetForm = () => {
    setSubject("");
    setQuestion("");
    setSuggestedAnswer("");
    setSpecSection("");
    setDrawingRef("");
    setLocation("");
    setPriority("normal");
    setBallInCourt("architect");
    setDateRequired(defaultDueDate);
    setCostImpact(false);
    setScheduleImpact(false);
    setCostAmount("");
    setScheduleDays("");
    setImpactNotes("");
    setValidationError(null);
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!subject.trim()) {
      setValidationError("RFI Subject is required.");
      return;
    }
    if (!question.trim()) {
      setValidationError("Question details are required.");
      return;
    }
    if (!dateRequired) {
      setValidationError("Date Required / Due Date is required.");
      return;
    }

    setValidationError(null);

    const payload: CreateRfiFormData = {
      projectId,
      subject: subject.trim(),
      question: question.trim(),
      suggestedAnswer: suggestedAnswer.trim() || undefined,
      specSection: specSection.trim() || undefined,
      drawingRef: drawingRef.trim() || undefined,
      location: location.trim() || undefined,
      priority,
      ballInCourt,
      dateRequired: new Date(dateRequired).toISOString(),
      costImpact,
      scheduleImpact,
      costAmount: costImpact && costAmount ? Number(costAmount) : undefined,
      scheduleDays:
        scheduleImpact && scheduleDays ? parseInt(scheduleDays, 10) : undefined,
      impactNotes:
        (costImpact || scheduleImpact) && impactNotes.trim()
          ? impactNotes.trim()
          : undefined,
    };

    try {
      await onSubmit(payload);
      resetForm();
      onClose();
    } catch (err: unknown) {
      const msg =
        (
          err as {
            response?: {
              data?: { error?: { message?: string }; message?: string };
            };
          }
        )?.response?.data?.error?.message ||
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ||
        "Failed to submit RFI. Please check your inputs.";
      setValidationError(msg);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-2xl bg-[#0F0F0F] border border-[#262626] shadow-2xl overflow-hidden rounded-lg flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#262626] bg-[#141414] shrink-0">
          <div className="flex items-center gap-2.5">
            <FileQuestion className="h-5 w-5 text-[#A68B5B]" />
            <div>
              <h2 className="text-base font-semibold text-white tracking-wide">
                Create Request for Information (RFI)
              </h2>
              <p className="text-xs text-[#737373]">
                Submit a formal inquiry for design, engineering, or field
                clarification
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="text-[#737373] hover:text-white transition-colors p-1"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Modal Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5 overflow-y-auto">
          {validationError && (
            <div className="flex items-center gap-2 p-3 bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs rounded">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}

          {/* Subject */}
          <div className="space-y-1.5">
            <label
              htmlFor="rfi-subject"
              className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider"
            >
              Subject / Title <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              id="rfi-subject"
              name="subject"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g., Clarification on Foundation Rebar Embedment Depth"
              className="w-full px-3.5 py-2.5 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] focus:ring-1 focus:ring-[#A68B5B] rounded transition-colors placeholder-[#525252]"
            />
          </div>

          {/* Question / Description */}
          <div className="space-y-1.5">
            <label
              htmlFor="rfi-question"
              className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider"
            >
              Question / Details <span className="text-rose-500">*</span>
            </label>
            <textarea
              id="rfi-question"
              name="question"
              required
              rows={4}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Detail the specific discrepancy, conflict, or information needed from the design team..."
              className="w-full px-3.5 py-2.5 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] focus:ring-1 focus:ring-[#A68B5B] rounded transition-colors placeholder-[#525252] resize-none"
            />
          </div>

          {/* Suggested Answer */}
          <div className="space-y-1.5">
            <label
              htmlFor="rfi-suggested-answer"
              className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider"
            >
              Contractor's Suggested Solution (Optional)
            </label>
            <textarea
              id="rfi-suggested-answer"
              name="suggestedAnswer"
              rows={2}
              value={suggestedAnswer}
              onChange={(e) => setSuggestedAnswer(e.target.value)}
              placeholder="Proposed recommendation to accelerate review..."
              className="w-full px-3.5 py-2.5 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] focus:ring-1 focus:ring-[#A68B5B] rounded transition-colors placeholder-[#525252] resize-none"
            />
          </div>

          {/* Specification, Drawing & Location */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="rfi-spec"
                className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider"
              >
                Spec Section
              </label>
              <input
                type="text"
                id="rfi-spec"
                name="specSection"
                value={specSection}
                onChange={(e) => setSpecSection(e.target.value)}
                placeholder="e.g., 03 30 00"
                className="w-full px-3.5 py-2 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] rounded transition-colors placeholder-[#525252]"
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="rfi-drawing"
                className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider"
              >
                Drawing Ref
              </label>
              <input
                type="text"
                id="rfi-drawing"
                name="drawingRef"
                value={drawingRef}
                onChange={(e) => setDrawingRef(e.target.value)}
                placeholder="e.g., S-102 Details 3 & 4"
                className="w-full px-3.5 py-2 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] rounded transition-colors placeholder-[#525252]"
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="rfi-location"
                className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider"
              >
                Location / Grid
              </label>
              <input
                type="text"
                id="rfi-location"
                name="location"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g., Grid B-4 / Level 2"
                className="w-full px-3.5 py-2 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] rounded transition-colors placeholder-[#525252]"
              />
            </div>
          </div>

          {/* Priority, Ball In Court & Date Required */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="rfi-priority"
                className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider"
              >
                Priority
              </label>
              <select
                id="rfi-priority"
                name="priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as RfiPriority)}
                className="w-full px-3.5 py-2 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] rounded transition-colors capitalize"
              >
                {PRIORITIES.map((p) => (
                  <option
                    key={p.value}
                    value={p.value}
                    className="bg-[#171717]"
                  >
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="rfi-ball-in-court"
                className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider"
              >
                Ball in Court
              </label>
              <select
                id="rfi-ball-in-court"
                name="ballInCourt"
                value={ballInCourt}
                onChange={(e) => setBallInCourt(e.target.value as BallInCourt)}
                className="w-full px-3.5 py-2 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] rounded transition-colors capitalize"
              >
                {BALL_IN_COURT_OPTIONS.map((opt) => (
                  <option
                    key={opt.value}
                    value={opt.value}
                    className="bg-[#171717]"
                  >
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="rfi-due-date"
                className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider"
              >
                Date Required <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <input
                  type="date"
                  id="rfi-due-date"
                  name="dateRequired"
                  required
                  value={dateRequired}
                  onChange={(e) => setDateRequired(e.target.value)}
                  className="w-full px-3.5 py-2 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] rounded transition-colors"
                />
              </div>
            </div>
          </div>

          {/* Impact Toggles */}
          <div className="p-4 bg-[#141414] border border-[#262626] rounded space-y-4">
            <p className="text-xs font-semibold text-[#A68B5B] uppercase tracking-wider">
              Cost & Schedule Impact Assessment
            </p>

            <div className="flex flex-wrap gap-6">
              <label className="flex items-center gap-2.5 cursor-pointer text-sm text-white">
                <input
                  type="checkbox"
                  checked={costImpact}
                  onChange={(e) => setCostImpact(e.target.checked)}
                  className="rounded border-[#2E2E2E] bg-[#171717] text-[#A68B5B] focus:ring-[#A68B5B] h-4 w-4"
                />
                <span>Cost Impact</span>
              </label>

              <label className="flex items-center gap-2.5 cursor-pointer text-sm text-white">
                <input
                  type="checkbox"
                  checked={scheduleImpact}
                  onChange={(e) => setScheduleImpact(e.target.checked)}
                  className="rounded border-[#2E2E2E] bg-[#171717] text-[#A68B5B] focus:ring-[#A68B5B] h-4 w-4"
                />
                <span>Schedule Impact</span>
              </label>
            </div>

            {(costImpact || scheduleImpact) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#262626]">
                {costImpact && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="rfi-cost-amount"
                      className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider"
                    >
                      Estimated Cost Amount ($)
                    </label>
                    <div className="relative">
                      <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#525252]" />
                      <input
                        type="number"
                        id="rfi-cost-amount"
                        min="0"
                        step="0.01"
                        value={costAmount}
                        onChange={(e) => setCostAmount(e.target.value)}
                        placeholder="0.00"
                        className="w-full pl-9 pr-3.5 py-2 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] rounded transition-colors"
                      />
                    </div>
                  </div>
                )}

                {scheduleImpact && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="rfi-schedule-days"
                      className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider"
                    >
                      Estimated Delay (Days)
                    </label>
                    <div className="relative">
                      <Clock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#525252]" />
                      <input
                        type="number"
                        id="rfi-schedule-days"
                        min="0"
                        step="1"
                        value={scheduleDays}
                        onChange={(e) => setScheduleDays(e.target.value)}
                        placeholder="e.g. 5"
                        className="w-full pl-9 pr-3.5 py-2 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] rounded transition-colors"
                      />
                    </div>
                  </div>
                )}

                <div className="sm:col-span-2 space-y-1.5">
                  <label
                    htmlFor="rfi-impact-notes"
                    className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider"
                  >
                    Impact Notes / Justification
                  </label>
                  <input
                    type="text"
                    id="rfi-impact-notes"
                    value={impactNotes}
                    onChange={(e) => setImpactNotes(e.target.value)}
                    placeholder="Describe potential critical path delay or change order expectation..."
                    className="w-full px-3.5 py-2 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] rounded transition-colors placeholder-[#525252]"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#262626]">
            <button
              type="button"
              onClick={handleClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[#A3A3A3] hover:text-white bg-[#171717] hover:bg-[#222222] border border-[#2E2E2E] rounded transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 text-xs font-semibold uppercase tracking-wider text-[#0A0A0A] bg-[#A68B5B] hover:bg-[#8A7048] disabled:opacity-50 disabled:pointer-events-none rounded transition-colors"
            >
              {isSubmitting ? "Submitting..." : "Submit RFI"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
