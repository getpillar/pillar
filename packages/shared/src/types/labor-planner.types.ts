import { z } from "zod";

// ============================================================================
// WORKERS
// ============================================================================

export const workerSkillSchema = z.object({
  id: z.string(),
  workerId: z.string(),
  skillName: z.string(),
  proficiency: z.enum(["beginner", "intermediate", "advanced", "expert"]),
  certRequired: z.boolean(),
  verifiedAt: z.string().datetime().nullable().optional(),
  createdAt: z.string().datetime().or(z.date()),
});

export type WorkerSkill = z.infer<typeof workerSkillSchema>;

export const createWorkerSkillSchema = z.object({
  skillName: z.string().min(1, "Skill name is required"),
  proficiency: z
    .enum(["beginner", "intermediate", "advanced", "expert"])
    .default("intermediate"),
  certRequired: z.boolean().default(false),
});

export type CreateWorkerSkillInput = z.infer<typeof createWorkerSkillSchema>;

export const workerSchema = z.object({
  id: z.string(),
  tenantId: z.string(),
  name: z.string(),
  employeeId: z.string().nullable().optional(),
  email: z.string().email().nullable().optional(),
  phone: z.string().nullable().optional(),
  userId: z.string().nullable().optional(),
  role: z.string(),
  classification: z.string(),
  trade: z.string().nullable().optional(),
  unionLocal: z.string().nullable().optional(),
  hourlyRate: z.number().or(z.string()).nullable().optional(),
  certifications: z.any(),
  status: z.string(),
  maxHoursPerWeek: z.number(),
  overtimeAllowed: z.boolean(),
  homeProjectId: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  isActive: z.boolean(),
  createdAt: z.string().datetime().or(z.date()),
  updatedAt: z.string().datetime().or(z.date()),
  skills: z.array(workerSkillSchema).optional(),
});

export type Worker = z.infer<typeof workerSchema>;

export const createWorkerSchema = z.object({
  name: z.string().min(1, "Name is required"),
  employeeId: z.string().optional(),
  email: z.string().email().optional().or(z.literal("")),
  phone: z.string().optional(),
  userId: z.string().optional(),
  role: z.string().min(1, "Role is required"),
  classification: z.string().default("journeyman"),
  trade: z.string().optional(),
  unionLocal: z.string().optional(),
  certifications: z.any().optional(),
  status: z.string().default("active"),
  hourlyRate: z.number().or(z.string()).optional(),
  maxHoursPerWeek: z.number().default(40),
  overtimeAllowed: z.boolean().default(true),
  homeProjectId: z.string().optional(),
  notes: z.string().optional(),
});

export type CreateWorkerInput = z.infer<typeof createWorkerSchema>;

export const updateWorkerSchema = createWorkerSchema.partial().extend({
  isActive: z.boolean().optional(),
  hourlyRate: z.number().or(z.string()).optional(),
});

export type UpdateWorkerInput = z.infer<typeof updateWorkerSchema>;

// ============================================================================
// SHIFT ASSIGNMENTS
// ============================================================================

export const shiftAssignmentSchema = z.object({
  id: z.string(),
  tenantId: z.string(),
  workerId: z.string(),
  projectId: z.string(),
  shiftDate: z.string().datetime().or(z.date()),
  startTime: z.string(),
  endTime: z.string(),
  hoursScheduled: z.number().or(z.string()),
  shiftType: z.string(),
  taskDescription: z.string().nullable().optional(),
  status: z.string(),
  hoursActual: z.number().or(z.string()).nullable().optional(),
  notes: z.string().nullable().optional(),
  createdBy: z.string().nullable().optional(),
  createdAt: z.string().datetime().or(z.date()),
  updatedAt: z.string().datetime().or(z.date()),
  worker: workerSchema.optional(),
  project: z.object({ id: z.string(), name: z.string() }).optional(),
});

export type ShiftAssignment = z.infer<typeof shiftAssignmentSchema>;

export const createShiftAssignmentSchema = z.object({
  workerId: z.string().min(1, "Worker ID is required"),
  projectId: z.string().min(1, "Project ID is required"),
  shiftDate: z.string(),
  startTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "Format must be HH:MM"),
  endTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "Format must be HH:MM"),
  hoursScheduled: z.number().min(0.1).optional(),
  shiftType: z.string().default("regular"),
  role: z.string().optional(),
  taskDescription: z.string().optional(),
  status: z.string().default("scheduled"),
  notes: z.string().optional(),
});

export type CreateShiftAssignmentInput = z.infer<
  typeof createShiftAssignmentSchema
>;

export const updateShiftAssignmentSchema = createShiftAssignmentSchema
  .partial()
  .extend({
    hoursActual: z.number().optional(),
  });

export type UpdateShiftAssignmentInput = z.infer<
  typeof updateShiftAssignmentSchema
>;

export const bulkCreateShiftSchema = z.object({
  workerIds: z.array(z.string()).min(1),
  projectId: z.string().min(1),
  shiftDate: z.string(),
  startTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "Format must be HH:MM"),
  endTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "Format must be HH:MM"),
  hoursScheduled: z.number().min(0.5),
  shiftType: z.string().default("regular"),
  taskDescription: z.string().optional(),
});

export type BulkCreateShiftInput = z.infer<typeof bulkCreateShiftSchema>;

// ============================================================================
// CAPACITY PLANNING
// ============================================================================

export const capacityQuerySchema = z.object({
  startDate: z.string(),
  endDate: z.string(),
  projectId: z.string().optional(),
  trade: z.string().optional(),
});
export type CapacityQuery = z.infer<typeof capacityQuerySchema>;

export const capacitySummarySchema = z.object({
  date: z.string(),
  totalWorkers: z.number(),
  totalHoursScheduled: z.number(),
  totalHoursAvailable: z.number(),
  projects: z.array(
    z.object({
      projectId: z.string(),
      projectName: z.string(),
      workersAssigned: z.number(),
      hoursScheduled: z.number(),
    }),
  ),
});

export type CapacitySummary = z.infer<typeof capacitySummarySchema>;

export const burnoutAlertSchema = z.object({
  workerId: z.string(),
  workerName: z.string(),
  role: z.string(),
  maxHoursPerWeek: z.number(),
  scheduledHours: z.number(),
  utilizationPercentage: z.number(),
  status: z.enum(["warning", "critical"]), // >80% warning, >100% critical
});

export type BurnoutAlert = z.infer<typeof burnoutAlertSchema>;
