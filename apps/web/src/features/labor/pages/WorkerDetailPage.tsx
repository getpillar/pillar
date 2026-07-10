import React, { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { PageHeader, LoadingSpinner } from "@/components/ui";
import { workerApi, shiftApi } from "@/lib/api";
import { format } from "date-fns";
import type {
  CreateWorkerSkillInput,
  CreateShiftAssignmentInput,
} from "@pillar/shared";
import { ShiftCalendar } from "../components/ShiftCalendar";

const Button = ({
  children,
  className,
  variant,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: string }) => (
  <button
    className={`inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium transition-colors disabled:opacity-50 ${variant === "outline" ? "border border-[#1A1A1A] text-white hover:bg-[#1A1A1A]" : "bg-[#A68B5B] text-black hover:bg-[#8A7048]"} ${className || ""}`}
    {...props}
  >
    {children}
  </button>
);
const Input = ({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) => (
  <input
    className={`flex h-10 w-full rounded-md border border-[#333] bg-[#1A1A1A] px-3 py-2 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-[#A68B5B] disabled:cursor-not-allowed disabled:opacity-50 ${className || ""}`}
    {...props}
  />
);

const Modal = ({
  isOpen,
  onClose,
  title,
  children,
}: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) => {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-lg bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg p-6 shadow-xl">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-xl font-semibold text-white">{title}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-white">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

export const WorkerDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [isSkillModalOpen, setIsSkillModalOpen] = useState(false);
  const [isShiftModalOpen, setIsShiftModalOpen] = useState(false);

  const { data: worker, isLoading } = useQuery({
    queryKey: ["worker", id],
    queryFn: () => workerApi.getWorker(id!),
    enabled: !!id,
  });

  const addSkillMutation = useMutation({
    mutationFn: (data: CreateWorkerSkillInput) =>
      workerApi.addSkill({ id: id!, data }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["worker", id] });
      setIsSkillModalOpen(false);
    },
    onError: (error: unknown) => {
      alert(
        (error as { response?: { data?: { error?: string } } }).response?.data
          ?.error || "Failed to add skill",
      );
    },
  });

  const removeSkillMutation = useMutation({
    mutationFn: (skillId: string) =>
      workerApi.removeSkill({ id: id!, skillId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["worker", id] });
    },
  });

  const addShiftMutation = useMutation({
    mutationFn: (data: CreateShiftAssignmentInput) =>
      shiftApi.createShift(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["worker", id] });
      setIsShiftModalOpen(false);
    },
    onError: (error: unknown) => {
      alert(
        (error as { response?: { data?: { error?: string } } }).response?.data
          ?.error || "Failed to assign shift (Possible conflict)",
      );
    },
  });

  if (isLoading)
    return (
      <div className="p-8">
        <LoadingSpinner />
      </div>
    );
  if (!worker) return <div className="p-8 text-white">Worker not found</div>;

  const handleAddSkill = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    addSkillMutation.mutate({
      skillName: formData.get("skillName") as string,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      proficiency: formData.get("proficiency") as any,
      certRequired: formData.get("certRequired") === "on",
    });
  };

  const handleAddShift = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    addShiftMutation.mutate({
      workerId: id!,
      projectId: formData.get("projectId") as string,
      shiftDate: formData.get("shiftDate") as string,
      startTime: formData.get("startTime") as string,
      endTime: formData.get("endTime") as string,
      hoursScheduled: Number(formData.get("hoursScheduled")),
      status: "scheduled",
      shiftType: "regular",
    });
  };

  return (
    <div className="space-y-6">
      <Link
        to="/workers"
        className="text-sm text-gray-400 hover:text-white flex items-center gap-1"
      >
        ← Back to Registry
      </Link>
      <PageHeader
        title={worker.name}
        description={`${worker.role} • ${worker.classification} ${worker.trade ? `• ${worker.trade}` : ""}`}
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="space-y-6">
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg p-6">
            <h3 className="text-lg font-semibold text-white mb-4">Details</h3>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-gray-400">Status</dt>
                <dd className="text-white capitalize">{worker.status}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-400">Employee ID</dt>
                <dd className="text-white">{worker.employeeId || "-"}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-400">Max Hrs/Week</dt>
                <dd className="text-white">{worker.maxHoursPerWeek}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-400">Email</dt>
                <dd className="text-white">{worker.email || "-"}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-400">Phone</dt>
                <dd className="text-white">{worker.phone || "-"}</dd>
              </div>
            </dl>
          </div>

          <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg p-6">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-semibold text-white">Skills</h3>
              <Button
                variant="outline"
                className="px-2 py-1 text-xs"
                onClick={() => setIsSkillModalOpen(true)}
              >
                Add
              </Button>
            </div>
            {worker.skills?.length === 0 ? (
              <p className="text-sm text-gray-500">No skills registered.</p>
            ) : (
              <ul className="space-y-2">
                {worker.skills?.map((skill) => (
                  <li
                    key={skill.id}
                    className="flex justify-between items-center p-2 border border-[#1A1A1A] rounded bg-[#111]"
                  >
                    <div>
                      <div className="text-sm text-white font-medium">
                        {skill.skillName}
                      </div>
                      <div className="text-xs text-gray-400 capitalize">
                        {skill.proficiency}{" "}
                        {skill.certRequired && "• Cert Required"}
                      </div>
                    </div>
                    <button
                      onClick={() => removeSkillMutation.mutate(skill.id)}
                      className="text-red-500 hover:text-red-400 text-xs"
                      disabled={removeSkillMutation.isPending}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="md:col-span-2 space-y-6">
          <div className="flex justify-between items-center">
            <h3 className="text-lg font-semibold text-white">
              Upcoming Shifts
            </h3>
            <Button onClick={() => setIsShiftModalOpen(true)}>
              Assign Shift
            </Button>
          </div>
          {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
          <ShiftCalendar
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            shifts={(worker as any).shifts || []}
            startDate={format(new Date(), "yyyy-MM-dd")}
            endDate={format(new Date(), "yyyy-MM-dd")}
          />
        </div>
      </div>

      <Modal
        isOpen={isSkillModalOpen}
        onClose={() => setIsSkillModalOpen(false)}
        title="Add Skill"
      >
        <form onSubmit={handleAddSkill} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">
              Skill Name *
            </label>
            <Input name="skillName" required placeholder="e.g., Welding" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">
              Proficiency
            </label>
            <select
              name="proficiency"
              className="w-full bg-[#1A1A1A] border border-[#333] text-white px-3 py-2 rounded focus:outline-none focus:border-[#A68B5B]"
            >
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
              <option value="expert">Expert</option>
            </select>
          </div>
          <div className="flex items-center gap-2">
            <input type="checkbox" name="certRequired" id="certRequired" />
            <label htmlFor="certRequired" className="text-sm text-gray-300">
              Certification Required
            </label>
          </div>
          <div className="flex justify-end gap-3 pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsSkillModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={addSkillMutation.isPending}>
              Add Skill
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={isShiftModalOpen}
        onClose={() => setIsShiftModalOpen(false)}
        title="Assign Shift"
      >
        <form onSubmit={handleAddShift} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">
              Project ID *
            </label>
            <Input name="projectId" required placeholder="UUID of project" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">
              Date *
            </label>
            <Input name="shiftDate" type="date" required />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-1">
                Start Time *
              </label>
              <Input name="startTime" type="time" required />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-1">
                End Time *
              </label>
              <Input name="endTime" type="time" required />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">
              Hours Scheduled *
            </label>
            <Input
              name="hoursScheduled"
              type="number"
              step="0.5"
              min="0.5"
              max="24"
              required
            />
          </div>
          <div className="flex justify-end gap-3 pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsShiftModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={addShiftMutation.isPending}>
              Assign
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
