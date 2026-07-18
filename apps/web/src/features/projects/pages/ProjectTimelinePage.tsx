import {
  Calendar,
  AlertTriangle,
  Clock,
  CheckCircle,
  Upload,
} from "lucide-react";
import { useParams } from "react-router-dom";
import { useState } from "react";
import { CsvImportModal } from "@/components/ui/CsvImportModal";
import { tasksApi } from "@/lib/api/tasks.api";
import { useQueryClient } from "@tanstack/react-query";

interface TimelineTaskItem {
  id: string;
  name?: string;
  title: string;
  status: string;
  color?: string;
  progress?: number;
  start?: string;
  end?: string;
  priority?: string;
  assignee?: { name: string };
  daysOverdue?: number;
}

import { useProjectTimeline } from "@/features/projects/hooks/useProjectTimeline";
import type { CreateTaskInput } from "@pillar/shared";

export function ProjectTimelinePage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { isLoading, timelineData, overdueTasks } = useProjectTimeline();
  const [showImport, setShowImport] = useState(false);
  const queryClient = useQueryClient();

  const handleImport = async (data: Partial<CreateTaskInput>[]) => {
    // Add projectId to each task row before sending
    const tasksWithProject = data.map((t) => ({
      ...t,
      projectId,
    })) as CreateTaskInput[];
    await tasksApi.bulkCreate(tasksWithProject);
    await queryClient.invalidateQueries({ queryKey: ["timeline", projectId] });
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
      </div>
    );
  }

  if (!timelineData) {
    return (
      <div className="text-center py-12 text-[#718096]">
        No timeline data available
      </div>
    );
  }

  const { project, tasks, summary } = timelineData;

  // Calculate timeline range
  const startDate = project.startDate
    ? new Date(project.startDate)
    : new Date();
  const endDate = project.endDate
    ? new Date(project.endDate)
    : new Date(startDate.getTime() + 90 * 24 * 60 * 60 * 1000);
  const totalDays = Math.ceil(
    (endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24),
  );

  const getTaskPosition = (task: TimelineTaskItem) => {
    if (!task.start) return { left: 0, width: 10 };
    const taskStart = new Date(task.start);
    const taskEnd = task.end
      ? new Date(task.end)
      : new Date(taskStart.getTime() + 7 * 24 * 60 * 60 * 1000);
    const daysDiff = Math.ceil(
      (taskStart.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24),
    );
    const taskDuration = Math.ceil(
      (taskEnd.getTime() - taskStart.getTime()) / (1000 * 60 * 60 * 24),
    );
    return {
      left: Math.max(0, (daysDiff / totalDays) * 100),
      width: Math.max(3, (taskDuration / totalDays) * 100),
    };
  };

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Calendar className="h-6 w-6 text-[#A68B5B]" />
            Project Timeline
          </h2>
          <p className="text-sm text-[#718096]">
            {project.startDate &&
              new Date(project.startDate).toLocaleDateString()}{" "}
            -{" "}
            {project.endDate && new Date(project.endDate).toLocaleDateString()}
          </p>
        </div>
        <div className="flex gap-4 text-sm">
          <div className="flex items-center gap-2">
            <div className="h-3 w-3 rounded-full bg-green-500" />
            <span>Completed ({summary.completed})</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="h-3 w-3 rounded-full bg-blue-950/400" />
            <span>In Progress ({summary.inProgress})</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="h-3 w-3 rounded-full bg-gray-400" />
            <span>Pending ({summary.pending})</span>
          </div>
          {summary.overdue > 0 && (
            <div className="flex items-center gap-2 text-red-400">
              <AlertTriangle className="h-4 w-4" />
              <span>{summary.overdue} Overdue</span>
            </div>
          )}
        </div>
        <button
          onClick={() => setShowImport(true)}
          className="inline-flex items-center justify-center gap-2 px-3 py-1.5 bg-[#111] border border-[#1A1A1A] text-white text-xs font-semibold tracking-[0.1em] uppercase hover:bg-[#1A1A1A] transition-all duration-300 rounded"
        >
          <Upload className="h-3 w-3" strokeWidth={1.5} />
          Import
        </button>
      </div>

      <CsvImportModal
        isOpen={showImport}
        onClose={() => setShowImport(false)}
        title="Import Tasks"
        fields={[
          { key: "title", label: "Task Title", required: true },
          { key: "description", label: "Description" },
          { key: "priority", label: "Priority (low, medium, high, urgent)" },
          { key: "startDate", label: "Start Date (YYYY-MM-DD)" },
          { key: "dueDate", label: "Due Date (YYYY-MM-DD)" },
        ]}
        onImport={handleImport}
      />

      {/* Overdue Alert */}
      {overdueTasks.length > 0 && (
        <div className="bg-red-950/20 border border-red-900/30 rounded p-4 mb-6">
          <h3 className="font-medium text-red-400 flex items-center gap-2 mb-2">
            <AlertTriangle className="h-5 w-5" />
            Overdue Tasks
          </h3>
          <div className="space-y-2">
            {overdueTasks.slice(0, 5).map((task: TimelineTaskItem) => (
              <div
                key={task.id}
                className="flex items-center justify-between text-sm"
              >
                <span className="text-[#E1E1E1]">{task.title}</span>
                <span className="text-red-400">
                  {task.daysOverdue} days overdue
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Gantt Chart */}
      <div className="bg-[#111111] rounded border border-[#1A1A1A] overflow-hidden">
        {/* Timeline Header */}
        <div className="border-b border-[#1A1A1A] p-4 flex">
          <div className="w-64 flex-shrink-0 font-medium text-[#E1E1E1]">
            Task
          </div>
          <div className="flex-1 relative">
            <div className="flex justify-between text-xs text-[#718096]">
              {[...Array(5)].map((_, i) => {
                const date = new Date(
                  startDate.getTime() +
                    (i / 4) * totalDays * 24 * 60 * 60 * 1000,
                );
                return (
                  <span key={i}>
                    {date.toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                    })}
                  </span>
                );
              })}
            </div>
          </div>
        </div>

        {/* Tasks */}
        {tasks.length === 0 ? (
          <div className="text-center py-12 text-[#718096]">
            No tasks with dates
          </div>
        ) : (
          <div className="divide-y divide-[#1A1A1A]">
            {tasks.map((task: TimelineTaskItem) => {
              const position = getTaskPosition(task);
              return (
                <div
                  key={task.id}
                  className="flex items-center hover:bg-[#111111]/[0.01]"
                >
                  <div className="w-64 flex-shrink-0 p-3 flex items-center gap-2">
                    {task.status === "completed" ? (
                      <CheckCircle className="h-4 w-4 text-green-500" />
                    ) : (
                      <Clock className="h-4 w-4 text-[#4A5568]" />
                    )}
                    <span
                      className={`text-sm ${task.status === "completed" ? "text-[#4A5568] line-through" : "text-white"}`}
                    >
                      {task.name}
                    </span>
                  </div>
                  <div className="flex-1 p-3 relative h-10">
                    <div
                      className={`absolute top-1/2 -translate-y-1/2 h-6 rounded-full ${task.color || "bg-blue-950/400"}`}
                      style={{
                        left: `${position.left}%`,
                        width: `${position.width}%`,
                        minWidth: "20px",
                      }}
                    >
                      {(task.progress ?? 0) > 0 && (
                        <div
                          className="h-full bg-[#111111]/30 rounded-full"
                          style={{ width: `${task.progress}%` }}
                        />
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="mt-4 flex items-center gap-6 text-xs text-[#718096]">
        <span>Drag task bars to adjust dates (coming soon)</span>
        <span>Click task to view details</span>
      </div>
    </div>
  );
}
