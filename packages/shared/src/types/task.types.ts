// Task Types
export type TaskStatus = "pending" | "in_progress" | "completed" | "blocked";
export type TaskPriority = "low" | "medium" | "high" | "urgent";

export interface Task {
  id: string;
  tenantId: string;
  projectId: string;
  parentId?: string | null;
  title: string;
  description?: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  startDate?: Date | null;
  dueDate?: Date | null;
  completedAt?: Date | null;
  estimatedHours?: number | null;
  actualHours?: number | null;
  assignedTo?: string | null;
  subcontractorId?: string | null;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateTaskInput {
  projectId: string;
  title: string;
  description?: string;
  parentId?: string;
  priority?: "low" | "medium" | "high" | "urgent";
  startDate?: string;
  dueDate?: string;
  assignedTo?: string;
  subcontractorId?: string;
}

export type UpdateTaskInput = Partial<CreateTaskInput>;
