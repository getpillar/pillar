/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import sensible from "@fastify/sensible";
import { Role, ALL_PERMISSIONS } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { equipmentRoutes } from "@/modules/equipment/routes/equipment.routes.js";
import { equipmentUtilizationRoutes } from "@/modules/equipment/routes/equipment-utilization.routes.js";
import * as EquipmentService from "@/modules/equipment/services/equipment.service.js";
import * as EquipmentUtilizationService from "@/modules/equipment/services/equipment-utilization.service.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    subscription: {
      findUnique: vi.fn().mockResolvedValue({
        planTier: "PROFESSIONAL",
        status: "ACTIVE",
      }),
    },
    planEntitlement: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    activityLog: {
      create: vi.fn().mockResolvedValue({ id: "log-1" }),
    },
  },
}));

vi.mock("@/plugins/cache.plugin.js", () => ({
  cacheService: {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue(undefined),
    del: vi.fn().mockResolvedValue(undefined),
    invalidateByTenantAndPattern: vi.fn().mockResolvedValue(undefined),
    generateListCacheKey: vi.fn().mockReturnValue("mock-cache-key"),
  },
}));

vi.mock("@/modules/equipment/services/equipment.service.js", () => ({
  getEquipmentList: vi.fn(),
  getEquipmentById: vi.fn(),
  createEquipment: vi.fn(),
  updateEquipment: vi.fn(),
  deleteEquipment: vi.fn(),
  checkoutEquipment: vi.fn(),
  checkinEquipment: vi.fn(),
  getMaintenanceList: vi.fn(),
  getMaintenanceById: vi.fn(),
  scheduleMaintenance: vi.fn(),
  updateMaintenanceRecord: vi.fn(),
  deleteMaintenanceRecord: vi.fn(),
  getEquipmentDocuments: vi.fn(),
  addEquipmentDocument: vi.fn(),
  deleteEquipmentDocument: vi.fn(),
  invalidateEquipmentCaches: vi.fn(),
}));

vi.mock(
  "@/modules/equipment/services/equipment-utilization.service.js",
  () => ({
    getEquipmentUtilizationSummary: vi.fn(),
  }),
);

describe("Equipment Routes Unit Tests (Phase 4.1)", () => {
  const mockTenantId = "11111111-1111-1111-1111-111111111111";
  const mockUserId = "22222222-2222-2222-2222-222222222222";
  const mockEquipmentId = "33333333-3333-3333-3333-333333333333";
  const mockProjectId = "44444444-4444-4444-4444-444444444444";
  const mockMaintenanceId = "55555555-5555-5555-5555-555555555555";
  const mockDocId = "66666666-6666-6666-6666-666666666666";
  const mockAssignedToId = "77777777-7777-7777-7777-777777777777";

  let app: any;
  let currentRole: Role | undefined;

  beforeEach(async () => {
    vi.clearAllMocks();
    currentRole = Role.Admin;

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(sensible);
    await app.register(errorHandler);

    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);
    app.decorateRequest("userPermissions", undefined);
    app.decorate(
      "requireIdempotency",
      vi.fn(async () => {}),
    );

    app.addHook("onRequest", async (req: any) => {
      req.tenantId = mockTenantId;
      req.userId = mockUserId;
      req.userRole = currentRole;
      req.userPermissions = ALL_PERMISSIONS;
    });

    await app.register(equipmentRoutes, { prefix: "/equipment" });
    await app.register(equipmentUtilizationRoutes, { prefix: "/equipment" });
    await app.ready();
  });

  describe("GET /equipment", () => {
    it("returns paginated equipment list scoped to tenant", async () => {
      vi.mocked(EquipmentService.getEquipmentList).mockResolvedValue({
        data: [{ id: mockEquipmentId, name: "Bulldozer", assetTag: "CAT-D6" }],
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      });

      const response = await app.inject({
        method: "GET",
        url: "/equipment?page=1&limit=20&category=heavy_equipment",
      });

      expect(response.statusCode).toBe(200);
      const json = response.json();
      expect(json.success).toBe(true);
      expect(json.data).toHaveLength(1);
      expect(json.pagination.total).toBe(1);
      expect(EquipmentService.getEquipmentList).toHaveBeenCalledWith(
        mockTenantId,
        expect.objectContaining({
          page: 1,
          limit: 20,
          category: "heavy_equipment",
        }),
      );
    });
  });

  describe("POST /equipment", () => {
    it("creates new equipment with valid payload and returns 201", async () => {
      const payload = {
        name: "Excavator 320",
        assetTag: "EXC-320-01",
        category: "heavy_equipment",
        status: "available",
      };

      vi.mocked(EquipmentService.createEquipment).mockResolvedValue({
        data: { id: mockEquipmentId, ...payload } as any,
      });

      const response = await app.inject({
        method: "POST",
        url: "/equipment",
        payload,
      });

      expect(response.statusCode).toBe(201);
      const json = response.json();
      expect(json.data.assetTag).toBe("EXC-320-01");
      expect(EquipmentService.createEquipment).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantId: mockTenantId,
          userId: mockUserId,
          ...payload,
        }),
      );
    });

    it("returns 400 when missing required fields (assetTag, name, category)", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/equipment",
        payload: {
          make: "Caterpillar",
        },
      });

      expect(response.statusCode).toBe(400);
      expect(EquipmentService.createEquipment).not.toHaveBeenCalled();
    });
  });

  describe("GET /equipment/:id", () => {
    it("returns equipment details when found", async () => {
      vi.mocked(EquipmentService.getEquipmentById).mockResolvedValue({
        data: { id: mockEquipmentId, name: "Excavator" } as any,
      });

      const response = await app.inject({
        method: "GET",
        url: `/equipment/${mockEquipmentId}`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().data.name).toBe("Excavator");
    });

    it("returns 404 when equipment does not exist", async () => {
      vi.mocked(EquipmentService.getEquipmentById).mockResolvedValue({
        error: "NOT_FOUND",
      });

      const response = await app.inject({
        method: "GET",
        url: `/equipment/${mockEquipmentId}`,
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe("PATCH /equipment/:id", () => {
    it("updates equipment with partial fields and returns 200", async () => {
      vi.mocked(EquipmentService.updateEquipment).mockResolvedValue({
        data: { id: mockEquipmentId, name: "Updated Excavator" } as any,
      });

      const response = await app.inject({
        method: "PATCH",
        url: `/equipment/${mockEquipmentId}`,
        payload: { name: "Updated Excavator" },
      });

      expect(response.statusCode).toBe(200);
      expect(EquipmentService.updateEquipment).toHaveBeenCalledWith(
        mockEquipmentId,
        mockTenantId,
        mockUserId,
        { name: "Updated Excavator" },
      );
    });

    it("returns 404 when updating non-existent equipment", async () => {
      vi.mocked(EquipmentService.updateEquipment).mockResolvedValue({
        error: "NOT_FOUND",
      });

      const response = await app.inject({
        method: "PATCH",
        url: `/equipment/${mockEquipmentId}`,
        payload: { name: "Non-existent" },
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe("DELETE /equipment/:id", () => {
    it("soft-deletes equipment and returns 204", async () => {
      vi.mocked(EquipmentService.deleteEquipment).mockResolvedValue({
        data: true,
      });

      const response = await app.inject({
        method: "DELETE",
        url: `/equipment/${mockEquipmentId}`,
      });

      expect(response.statusCode).toBe(204);
      expect(EquipmentService.deleteEquipment).toHaveBeenCalledWith(
        mockEquipmentId,
        mockTenantId,
        mockUserId,
      );
    });

    it("returns 404 when deleting non-existent equipment", async () => {
      vi.mocked(EquipmentService.deleteEquipment).mockResolvedValue({
        error: "NOT_FOUND",
      });

      const response = await app.inject({
        method: "DELETE",
        url: `/equipment/${mockEquipmentId}`,
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe("POST /equipment/:id/checkout & /checkin", () => {
    it("checks out equipment to a project successfully", async () => {
      vi.mocked(EquipmentService.checkoutEquipment).mockResolvedValue({
        data: {
          id: mockEquipmentId,
          status: "in_use",
          currentProjectId: mockProjectId,
        } as any,
      });

      const payload = {
        assignedToId: mockAssignedToId,
        projectId: mockProjectId,
        conditionOut: "excellent",
      };

      const response = await app.inject({
        method: "POST",
        url: `/equipment/${mockEquipmentId}/checkout`,
        payload,
      });

      expect(response.statusCode).toBe(201);
      expect(EquipmentService.checkoutEquipment).toHaveBeenCalledWith(
        mockEquipmentId,
        mockTenantId,
        mockUserId,
        expect.objectContaining(payload),
      );
    });

    it("checks in equipment and marks it available", async () => {
      vi.mocked(EquipmentService.checkinEquipment).mockResolvedValue({
        data: {
          id: mockEquipmentId,
          status: "available",
          currentProjectId: null,
        } as any,
      });

      const payload = {
        conditionIn: "good",
      };

      const response = await app.inject({
        method: "POST",
        url: `/equipment/${mockEquipmentId}/checkin`,
        payload,
      });

      expect(response.statusCode).toBe(200);
      expect(EquipmentService.checkinEquipment).toHaveBeenCalledWith(
        mockEquipmentId,
        mockTenantId,
        mockUserId,
        expect.objectContaining(payload),
      );
    });
  });

  describe("Maintenance CRUD Endpoints", () => {
    it("GET /equipment/maintenance returns maintenance list", async () => {
      vi.mocked(EquipmentService.getMaintenanceList).mockResolvedValue({
        data: [{ id: mockMaintenanceId, description: "Oil change", cost: 250 }],
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      });

      const response = await app.inject({
        method: "GET",
        url: `/equipment/maintenance?equipmentId=${mockEquipmentId}`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().data).toHaveLength(1);
    });

    it("POST /equipment/maintenance creates maintenance log and returns 201", async () => {
      const payload = {
        equipmentId: mockEquipmentId,
        title: "500-hour service inspection",
        type: "scheduled",
        scheduledDate: new Date().toISOString(),
      };

      vi.mocked(EquipmentService.scheduleMaintenance).mockResolvedValue({
        data: { id: mockMaintenanceId, ...payload } as any,
      });

      const response = await app.inject({
        method: "POST",
        url: `/equipment/maintenance`,
        payload,
      });

      expect(response.statusCode).toBe(201);
      expect(EquipmentService.scheduleMaintenance).toHaveBeenCalledWith(
        expect.objectContaining({
          equipmentId: mockEquipmentId,
          tenantId: mockTenantId,
          userId: mockUserId,
          title: "500-hour service inspection",
          type: "scheduled",
        }),
      );
    });

    it("PATCH /equipment/maintenance/:id updates maintenance log", async () => {
      vi.mocked(EquipmentService.updateMaintenanceRecord).mockResolvedValue({
        data: { id: mockMaintenanceId, status: "completed" } as any,
      });

      const response = await app.inject({
        method: "PATCH",
        url: `/equipment/maintenance/${mockMaintenanceId}`,
        payload: { status: "completed" },
      });

      expect(response.statusCode).toBe(200);
      expect(EquipmentService.updateMaintenanceRecord).toHaveBeenCalledWith(
        mockMaintenanceId,
        mockTenantId,
        mockUserId,
        { status: "completed" },
      );
    });

    it("DELETE /equipment/maintenance/:id deletes maintenance log", async () => {
      vi.mocked(EquipmentService.deleteMaintenanceRecord).mockResolvedValue({
        success: true,
      });

      const response = await app.inject({
        method: "DELETE",
        url: `/equipment/maintenance/${mockMaintenanceId}`,
      });

      expect(response.statusCode).toBe(204);
    });
  });

  describe("Equipment Documents Endpoints", () => {
    it("GET /equipment/:id/documents returns document list", async () => {
      vi.mocked(EquipmentService.getEquipmentDocuments).mockResolvedValue({
        data: [
          { id: mockDocId, name: "Telematics Manual.pdf", type: "manual" },
        ] as any,
      });

      const response = await app.inject({
        method: "GET",
        url: `/equipment/${mockEquipmentId}/documents`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().data).toHaveLength(1);
    });

    it("POST /equipment/:id/documents creates document record and returns 201", async () => {
      const payload = {
        name: "OSHA Inspection Certificate.pdf",
        type: "certificate",
        fileUrl: "https://storage.pillar.build/tenant-1/osha-cert.pdf",
        fileSize: 1048576,
        mimeType: "application/pdf",
      };

      vi.mocked(EquipmentService.addEquipmentDocument).mockResolvedValue({
        data: { id: mockDocId, ...payload } as any,
      });

      const response = await app.inject({
        method: "POST",
        url: `/equipment/${mockEquipmentId}/documents`,
        payload,
      });

      expect(response.statusCode).toBe(201);
      expect(EquipmentService.addEquipmentDocument).toHaveBeenCalledWith(
        mockEquipmentId,
        mockTenantId,
        mockUserId,
        expect.objectContaining({ name: payload.name, type: "certificate" }),
      );
    });

    it("DELETE /equipment/documents/:documentId deletes equipment document", async () => {
      vi.mocked(EquipmentService.deleteEquipmentDocument).mockResolvedValue({
        success: true,
      });

      const response = await app.inject({
        method: "DELETE",
        url: `/equipment/documents/${mockDocId}`,
      });

      expect(response.statusCode).toBe(204);
    });
  });

  describe("GET /equipment/utilization", () => {
    it("returns equipment utilization summary", async () => {
      vi.mocked(
        EquipmentUtilizationService.getEquipmentUtilizationSummary,
      ).mockResolvedValue({
        data: {
          summary: {
            totalEquipment: 10,
            activeEquipment: 7,
            averageUtilizationRate: 70,
            totalIdleCost: 12000,
          },
          items: [],
        } as any,
      });

      const response = await app.inject({
        method: "GET",
        url: "/equipment/utilization?days=30",
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().data.summary.totalEquipment).toBe(10);
    });
  });
});
