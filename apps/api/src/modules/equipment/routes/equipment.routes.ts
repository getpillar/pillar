import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { idParamSchema } from "../../../common/schemas/common.schema.js";
import * as EquipmentService from "../services/equipment.service.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";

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

const createEquipmentSchema = z.object({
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
  notes: z.string().optional(),
  customFields: z.record(z.unknown()).optional(),
});

const updateEquipmentSchema = createEquipmentSchema.partial().extend({
  status: z.enum(EQUIPMENT_STATUS).optional(),
  condition: z.enum(EQUIPMENT_CONDITION).optional(),
  currentProjectId: z.string().uuid().nullable().optional(),
  isActive: z.boolean().optional(),
});

const checkoutEquipmentSchema = z.object({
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

const checkinEquipmentSchema = z.object({
  conditionIn: z.enum(EQUIPMENT_CONDITION),
  meterIn: z.number().optional(),
  notesIn: z.string().optional(),
  photoInUrl: z.string().url().optional(),
  signatureInUrl: z.string().url().optional(),
});

const createMaintenanceSchema = z.object({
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

const updateMaintenanceSchema = createMaintenanceSchema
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

export const equipmentRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/", async (request, reply) => {
    const tenantId = request.tenantId;
    const query = request.query as Record<string, string>;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await EquipmentService.getEquipmentList(tenantId, query);
    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await EquipmentService.getEquipmentById(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Equipment not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: {
          code: "NO_CONTEXT",
          message: "Tenant and user context required",
        },
      });
    }

    const body = createEquipmentSchema.parse(request.body);

    const result = await EquipmentService.createEquipment({
      ...body,
      tenantId,
      userId,
    });

    if (result.error === "DUPLICATE") {
      return reply.status(409).send({
        success: false,
        error: { code: "DUPLICATE", message: "Asset tag already exists" },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.patch("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: {
          code: "NO_CONTEXT",
          message: "Tenant and user context required",
        },
      });
    }

    const body = updateEquipmentSchema.parse(request.body);

    const result = await EquipmentService.updateEquipment(
      id,
      tenantId,
      userId,
      body,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Equipment not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.delete(
    "/:id",
    { preHandler: requireRoles(["owner", "admin"]) },
    async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await EquipmentService.deleteEquipment(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Equipment not found" },
      });
    }

    return reply.status(204).send();
  });

  fastify.post("/:id/checkout", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Context required" },
      });
    }

    const body = checkoutEquipmentSchema.parse(request.body);

    const result = await EquipmentService.checkoutEquipment(
      id,
      tenantId,
      userId,
      body,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Equipment not found" },
      });
    }

    if (result.error === "NOT_AVAILABLE") {
      return reply.status(400).send({
        success: false,
        error: { code: "NOT_AVAILABLE", message: result.message },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.post("/:id/checkin", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Context required" },
      });
    }

    const body = checkinEquipmentSchema.parse(request.body);

    const result = await EquipmentService.checkinEquipment(
      id,
      tenantId,
      userId,
      body,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Equipment not found" },
      });
    }

    if (result.error === "NOT_CHECKED_OUT") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "NOT_CHECKED_OUT",
          message: "Equipment is not currently checked out",
        },
      });
    }

    if (result.error === "NO_ASSIGNMENT") {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_ASSIGNMENT", message: "No active assignment found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/:id/history", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await EquipmentService.getEquipmentHistory(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Equipment not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/maintenance", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Context required" },
      });
    }

    const body = createMaintenanceSchema.parse(request.body);

    const result = await EquipmentService.scheduleMaintenance({
      ...body,
      tenantId,
      userId,
    });

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Equipment not found" },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.patch("/maintenance/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Context required" },
      });
    }

    const body = updateMaintenanceSchema.parse(request.body);

    const result = await EquipmentService.updateMaintenanceRecord(
      id,
      tenantId,
      userId,
      body,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Maintenance record not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/due-maintenance", async (request, reply) => {
    const tenantId = request.tenantId;
    const query = request.query as { days?: string };
    const days = parseInt(query.days || "30", 10);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await EquipmentService.getDueMaintenance(tenantId, days);

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/analytics", async (request, reply) => {
    const tenantId = request.tenantId;
    const query = request.query as { startDate?: string; endDate?: string };

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const startDate = query.startDate
      ? new Date(query.startDate)
      : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const endDate = query.endDate ? new Date(query.endDate) : new Date();

    const result = await EquipmentService.getEquipmentAnalytics(
      tenantId,
      startDate,
      endDate,
    );

    return reply.send({ success: true, data: result.data });
  });
};
