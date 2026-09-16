import { useState } from "react";
import { X, Calendar, Clock, AlertCircle, Layers } from "lucide-react";
import type { Task, CreateTaskInput, TaskPriority } from "@pillar/shared";

interface CreateTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: CreateTaskInput) => Promise<unknown>;
  projectId: string;
  existingTasks: Task[];
  initialParentId?: string;
  isSubmitting?: boolean;
}

export function CreateTaskModal({
  isOpen,
  onClose,
  onSubmit,
  projectId,
  existingTasks,
  initialParentId,
  isSubmitting,
}: CreateTaskModalProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [parentId, setParentId] = useState<string>(initialParentId || "");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [startDate, setStartDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [estimatedHours, setEstimatedHours] = useState<string>("");
  const [selectedDependencies, setSelectedDependencies] = useState<string[]>(
    [],
  );
  const [validationError, setValidationError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setValidationError("Task title is required");
      return;
    }

    setValidationError(null);

    const payload: CreateTaskInput = {
      projectId,
      title: title.trim(),
      description: description.trim() || undefined,
      parentId: parentId || undefined,
      priority,
      startDate: startDate || undefined,
      dueDate: dueDate || undefined,
      estimatedHours: estimatedHours ? Number(estimatedHours) : undefined,
      dependsOn:
        selectedDependencies.length > 0 ? selectedDependencies : undefined,
    };

    try {
      await onSubmit(payload);
      // Reset form
      setTitle("");
      setDescription("");
      setParentId("");
      setPriority("medium");
      setStartDate("");
      setDueDate("");
      setEstimatedHours("");
      setSelectedDependencies([]);
      onClose();
    } catch {
      // Error handled by parent toast
    }
  };

  const toggleDependency = (taskId: string) => {
    setSelectedDependencies((prev) =>
      prev.includes(taskId)
        ? prev.filter((id) => id !== taskId)
        : [...prev, taskId],
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-2xl bg-[#0F0F0F] border border-[#262626] shadow-2xl overflow-hidden rounded-lg">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#262626] bg-[#141414]">
          <div className="flex items-center gap-2.5">
            <Layers className="h-5 w-5 text-[#A68B5B]" />
            <h2 className="text-base font-semibold text-white tracking-wide">
              Create New Task
            </h2>
          </div>
          <button
            onClick={onClose}
            className="text-[#737373] hover:text-white transition-colors p-1"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form Body */}
        <form
          onSubmit={handleSubmit}
          className="p-6 space-y-5 max-h-[80vh] overflow-y-auto"
        >
          {validationError && (
            <div className="flex items-center gap-2 p-3 bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs rounded">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}

          {/* Title */}
          <div className="space-y-1.5">
            <label
              htmlFor="task-title"
              className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider"
            >
              Task Title <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              id="task-title"
              name="title"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Concrete Pouring - Foundation Level B1"
              className="w-full px-3.5 py-2.5 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] focus:ring-1 focus:ring-[#A68B5B] rounded transition-colors placeholder-[#525252]"
            />
          </div>

          {/* Description */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider">
              Description / Scope of Work
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Provide execution details, specifications, or location notes..."
              className="w-full px-3.5 py-2.5 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] focus:ring-1 focus:ring-[#A68B5B] rounded transition-colors placeholder-[#525252] resize-none"
            />
          </div>

          {/* Parent Task & Priority */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider">
                Parent Task (WBS Hierarchy)
              </label>
              <select
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] rounded transition-colors"
              >
                <option value="">None (Top-level Phase / Task)</option>
                {existingTasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.wbsNumber ? `${t.wbsNumber} - ` : ""}
                    {t.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full px-3.5 py-2.5 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] rounded transition-colors"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent (Critical)</option>
              </select>
            </div>
          </div>

          {/* Dates & Estimated Hours */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-[#A68B5B]" />
                Start Date
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] rounded transition-colors [color-scheme:dark]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-[#A68B5B]" />
                Due Date
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] rounded transition-colors [color-scheme:dark]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-[#A68B5B]" />
                Est. Hours
              </label>
              <input
                type="number"
                min="0"
                step="0.5"
                value={estimatedHours}
                onChange={(e) => setEstimatedHours(e.target.value)}
                placeholder="40"
                className="w-full px-3.5 py-2.5 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] rounded transition-colors placeholder-[#525252]"
              />
            </div>
          </div>

          {/* Upstream Dependencies */}
          {existingTasks.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-[#262626]">
              <label className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider">
                Predecessors / Dependencies (CPM Network)
              </label>
              <p className="text-xs text-[#737373]">
                Select tasks that must complete before this task can begin:
              </p>
              <div className="max-h-36 overflow-y-auto space-y-1.5 p-2 bg-[#141414] border border-[#262626] rounded">
                {existingTasks.map((t) => {
                  const isChecked = selectedDependencies.includes(t.id);
                  return (
                    <label
                      key={t.id}
                      className="flex items-center gap-2.5 p-1.5 rounded hover:bg-[#1C1C1C] cursor-pointer text-xs transition-colors"
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleDependency(t.id)}
                        className="rounded border-[#3A3A3A] bg-[#222222] text-[#A68B5B] focus:ring-[#A68B5B]"
                      />
                      <span className="text-zinc-300 truncate font-medium">
                        {t.wbsNumber ? `[${t.wbsNumber}] ` : ""}
                        {t.title}
                      </span>
                      <span className="text-[#666666] text-[10px] ml-auto shrink-0 uppercase">
                        {t.status}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#262626]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium uppercase tracking-wider text-[#A3A3A3] hover:text-white bg-transparent hover:bg-[#1F1F1F] rounded transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 text-xs font-medium uppercase tracking-wider bg-[#A68B5B] hover:bg-[#8F7448] text-[#0A0A0A] font-semibold rounded transition-colors shadow disabled:opacity-50"
            >
              {isSubmitting ? "Creating..." : "Create Task"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
