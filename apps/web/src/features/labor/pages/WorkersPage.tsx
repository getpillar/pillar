import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { PageHeader, LoadingSpinner } from "@/components/ui";
import { workerApi } from "@/lib/api";
import { Link } from "react-router-dom";
import type { CreateWorkerInput } from "@pillar/shared";

// Local component overrides to bypass alias issues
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

export const WorkersPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [tradeFilter, setTradeFilter] = useState("");

  const { data: workers, isLoading } = useQuery({
    queryKey: ["workers", tradeFilter],
    queryFn: () =>
      workerApi.getWorkers(tradeFilter ? { trade: tradeFilter } : undefined),
  });

  const createMutation = useMutation({
    mutationFn: workerApi.createWorker,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workers"] });
      setIsCreateModalOpen(false);
    },
    onError: (error: unknown) => {
      alert(
        (error as { response?: { data?: { error?: string } } }).response?.data
          ?.error || "Failed to create worker",
      );
    },
  });

  const handleCreate = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const payload: CreateWorkerInput = {
      name: formData.get("name") as string,
      role: formData.get("role") as string,
      trade: (formData.get("trade") as string) || undefined,
      classification:
        (formData.get("classification") as string) || "journeyman",
      maxHoursPerWeek: Number(formData.get("maxHoursPerWeek")) || 40,
      employeeId: (formData.get("employeeId") as string) || undefined,
      status: "active",
      overtimeAllowed: true,
    };
    createMutation.mutate(payload);
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-start">
        <PageHeader
          title="Workforce Registry"
          description="Manage workers, their skills, and certifications."
        />
        <Button onClick={() => setIsCreateModalOpen(true)}>Add Worker</Button>
      </div>

      <div className="flex gap-4 mb-6">
        <Input
          placeholder="Filter by trade (e.g., electrical, carpentry)..."
          value={tradeFilter}
          onChange={(e) => setTradeFilter(e.target.value)}
          className="max-w-md"
        />
      </div>

      <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg overflow-hidden">
        {isLoading ? (
          <div className="p-8">
            <LoadingSpinner />
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr>
                <th className="border-b border-[#1A1A1A] py-3 px-4 text-xs font-medium text-gray-400 uppercase">
                  Worker Name
                </th>
                <th className="border-b border-[#1A1A1A] py-3 px-4 text-xs font-medium text-gray-400 uppercase">
                  Role / Trade
                </th>
                <th className="border-b border-[#1A1A1A] py-3 px-4 text-xs font-medium text-gray-400 uppercase">
                  Class
                </th>
                <th className="border-b border-[#1A1A1A] py-3 px-4 text-xs font-medium text-gray-400 uppercase">
                  Status
                </th>
                <th className="border-b border-[#1A1A1A] py-3 px-4 text-xs font-medium text-gray-400 uppercase">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {workers?.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-gray-500">
                    No workers found. Add your first worker to get started.
                  </td>
                </tr>
              ) : (
                workers?.map((worker) => (
                  <tr
                    key={worker.id}
                    className="border-b border-[#1A1A1A] hover:bg-[#111]"
                  >
                    <td className="py-3 px-4">
                      <div className="text-sm font-medium text-white">
                        {worker.name}
                      </div>
                      <div className="text-xs text-gray-500">
                        {worker.employeeId || "No ID"}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-sm text-gray-300 capitalize">
                        {worker.role}
                      </div>
                      <div className="text-xs text-gray-500 capitalize">
                        {worker.trade || "-"}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-sm text-gray-300 capitalize">
                      {worker.classification}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${worker.isActive ? "bg-green-500/10 text-green-400" : "bg-red-500/10 text-red-400"}`}
                      >
                        {worker.status}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <Link
                        to={`/workers/${worker.id}`}
                        className="text-[#A68B5B] hover:text-[#8A7048] text-sm font-medium"
                      >
                        View Details
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>

      <Modal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        title="Add New Worker"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">
              Name *
            </label>
            <Input name="name" required placeholder="John Doe" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-1">
                Role *
              </label>
              <select
                name="role"
                required
                className="w-full bg-[#1A1A1A] border border-[#333] text-white px-3 py-2 rounded focus:outline-none focus:border-[#A68B5B]"
              >
                <option value="laborer">Laborer</option>
                <option value="foreman">Foreman</option>
                <option value="operator">Operator</option>
                <option value="electrician">Electrician</option>
                <option value="plumber">Plumber</option>
                <option value="carpenter">Carpenter</option>
                <option value="superintendent">Superintendent</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-1">
                Trade
              </label>
              <Input name="trade" placeholder="e.g., electrical" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-1">
                Classification
              </label>
              <select
                name="classification"
                className="w-full bg-[#1A1A1A] border border-[#333] text-white px-3 py-2 rounded focus:outline-none focus:border-[#A68B5B]"
              >
                <option value="apprentice">Apprentice</option>
                <option value="journeyman">Journeyman</option>
                <option value="foreman">Foreman</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-1">
                Employee ID
              </label>
              <Input name="employeeId" placeholder="e.g., EMP-1234" />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">
              Max Hours / Week
            </label>
            <Input
              name="maxHoursPerWeek"
              type="number"
              defaultValue={40}
              min={10}
              max={80}
            />
          </div>
          <div className="flex justify-end gap-3 pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsCreateModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? "Creating..." : "Create Worker"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
