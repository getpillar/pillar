import { z } from "zod";

const EQUIPMENT_CATEGORY = [
  "tool",
  "vehicle",
  "heavy_equipment",
  "safety",
  "electronics",
  "other",
] as const;
const EQUIPMENT_STATUS = [
  "available",
  "checked_out",
  "maintenance",
  "retired",
  "lost",
] as const;
const EQUIPMENT_CONDITION = [
  "excellent",
  "good",
  "fair",
  "poor",
  "needs_repair",
] as const;
const MAINTENANCE_TYPE = [
  "scheduled",
  "preventive",
  "repair",
  "inspection",
  "calibration",
  "emergency",
] as const;
const MAINTENANCE_STATUS = [
  "scheduled",
  "in_progress",
  "completed",
  "cancelled",
  "overdue",
] as const;

export const createEquipmentSchema = z.object({
  assetTag: z.string().min(1).max(100),
  name: z.string().min(1).max(255),
  description: z.string().optional(),
  category: z.enum(EQUIPMENT_CATEGORY),
  subcategory: z.string().max(100).optional(),
  manufacturer: z.string().max(255).optional(),
  model: z.string().max(255).optional(),
  serialNumber: z.string().max(255).optional(),
  purchaseDate: z.string().optional(),
  purchasePrice: z.number().optional(),
  warrantyExpiry: z.string().optional(),
  depreciationRate: z.number().min(0).max(100).optional(),
  storageLocation: z.string().max(255).optional(),
  maintenanceIntervalDays: z.number().int().positive().optional(),
  meterReading: z.number().optional(),
  meterUnit: z.string().max(20).optional(),
  imageUrl: z.string().url().optional(),
  status: z.enum(EQUIPMENT_STATUS).optional(),
  condition: z.enum(EQUIPMENT_CONDITION).optional(),
  currentProjectId: z.string().uuid().nullable().optional(),
  notes: z.string().optional(),
  customFields: z.record(z.unknown()).optional(),
});

export const updateEquipmentSchema = createEquipmentSchema.partial().extend({
  status: z.enum(EQUIPMENT_STATUS).optional(),
  condition: z.enum(EQUIPMENT_CONDITION).optional(),
  currentProjectId: z.string().uuid().nullable().optional(),
  isActive: z.boolean().optional(),
});

export const checkoutEquipmentSchema = z.object({
  assignedToId: z.string().uuid(),
  projectId: z.string().uuid().optional(),
  purpose: z.string().max(500).optional(),
  expectedReturnAt: z.string().optional(),
  conditionOut: z.enum(EQUIPMENT_CONDITION),
  meterOut: z.number().optional(),
  notesOut: z.string().optional(),
  photoOutUrl: z.string().url().optional(),
  signatureOutUrl: z.string().url().optional(),
});

export const checkinEquipmentSchema = z.object({
  conditionIn: z.enum(EQUIPMENT_CONDITION),
  meterIn: z.number().optional(),
  notesIn: z.string().optional(),
  photoInUrl: z.string().url().optional(),
  signatureInUrl: z.string().url().optional(),
});

export const createMaintenanceSchema = z.object({
  equipmentId: z.string().uuid(),
  type: z.enum(MAINTENANCE_TYPE),
  title: z.string().min(1).max(255),
  description: z.string().optional(),
  priority: z.enum(["low", "normal", "high", "urgent"]).optional(),
  scheduledDate: z.string(),
  dueDate: z.string().optional(),
  vendor: z.string().max(255).optional(),
  workOrderNumber: z.string().max(100).optional(),
});

export const updateMaintenanceSchema = createMaintenanceSchema
  .partial()
  .omit({ equipmentId: true })
  .extend({
    status: z.enum(MAINTENANCE_STATUS).optional(),
    performedById: z.string().uuid().optional(),
    completedDate: z.string().optional(),
    laborHours: z.number().optional(),
    partsCost: z.number().optional(),
    laborCost: z.number().optional(),
    otherCost: z.number().optional(),
    meterReading: z.number().optional(),
    findings: z.string().optional(),
    actionsTaken: z.string().optional(),
    partsUsed: z
      .array(
        z.object({
          name: z.string(),
          quantity: z.number(),
          cost: z.number().optional(),
        }),
      )
      .optional(),
    receiptUrl: z.string().url().optional(),
    followUpRequired: z.boolean().optional(),
    followUpNotes: z.string().optional(),
    nextScheduledDate: z.string().optional(),
  });

export type CreateEquipmentDTO = z.infer<typeof createEquipmentSchema>;
export type UpdateEquipmentDTO = z.infer<typeof updateEquipmentSchema>;
export type CheckoutEquipmentDTO = z.infer<typeof checkoutEquipmentSchema>;
export type CheckinEquipmentDTO = z.infer<typeof checkinEquipmentSchema>;
export type CreateMaintenanceDTO = z.infer<typeof createMaintenanceSchema>;
export type UpdateMaintenanceDTO = z.infer<typeof updateMaintenanceSchema>;
