import { z } from "zod";
import { workerSchema } from "./labor-planner.types";

export const timecardEntrySchema = z.object({
  id: z.string(),
  timecardId: z.string(),
  clockInAt: z.string().datetime().or(z.date()),
  clockOutAt: z.string().datetime().or(z.date()).nullable().optional(),
  clockInLat: z.number(),
  clockInLng: z.number(),
  clockInAccuracy: z.number().nullable().optional(),
  clockInWithinFence: z.boolean(),
  clockOutLat: z.number().nullable().optional(),
  clockOutLng: z.number().nullable().optional(),
  clockOutAccuracy: z.number().nullable().optional(),
  clockOutWithinFence: z.boolean().nullable().optional(),
  hoursWorked: z.number().or(z.string()).nullable().optional(),
  entryType: z.string(),
  notes: z.string().nullable().optional(),
  createdAt: z.string().datetime().or(z.date()),
});

export type TimecardEntry = z.infer<typeof timecardEntrySchema>;

export const timecardSchema = z.object({
  id: z.string(),
  tenantId: z.string(),
  workerId: z.string(),
  projectId: z.string(),
  cardDate: z.string().datetime().or(z.date()),
  status: z.string(),
  totalRegularHours: z.number().or(z.string()),
  totalOvertimeHours: z.number().or(z.string()),
  totalHours: z.number().or(z.string()),
  approvedById: z.string().nullable().optional(),
  approvedAt: z.string().datetime().or(z.date()).nullable().optional(),
  rejectionReason: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  createdAt: z.string().datetime().or(z.date()),
  updatedAt: z.string().datetime().or(z.date()),
  worker: workerSchema.optional(),
  entries: z.array(timecardEntrySchema).optional(),
});

export type Timecard = z.infer<typeof timecardSchema>;

export const clockInSchema = z.object({
  workerId: z.string().min(1, "Worker ID is required"),
  projectId: z.string().min(1, "Project ID is required"),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  accuracy: z.number().optional(),
  clockIn: z.string().optional(),
  location: z.string().optional(),
  entryType: z.string().default("regular"),
  timezone: z.string().optional(),
});

export type ClockInInput = z.infer<typeof clockInSchema>;

export const clockOutSchema = z.object({
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  accuracy: z.number().optional(),
  clockOut: z.string().optional(),
  summaryNotes: z.string().optional(),
  notes: z.string().optional(),
});

export type ClockOutInput = z.infer<typeof clockOutSchema>;

export const timecardApprovalSchema = z.object({
  status: z.enum(["approved", "rejected"]),
  rejectionReason: z.string().optional(),
});

export type TimecardApprovalInput = z.infer<typeof timecardApprovalSchema>;

export const timecardSummarySchema = z.object({
  workerId: z.string(),
  workerName: z.string(),
  totalHours: z.number(),
  days: z.record(z.string(), z.number()), // e.g., { "2023-10-01": 8, "2023-10-02": 8.5 }
});

export type TimecardSummary = z.infer<typeof timecardSummarySchema>;
