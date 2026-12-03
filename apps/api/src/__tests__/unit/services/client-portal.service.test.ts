/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { prisma } from "@pillar/database";
import { hashToken } from "@/common/utils/token.util.js";
import * as ClientPortalService from "@/modules/portals/services/client-portal.service.js";

const mockTenantId = "11111111-1111-1111-1111-111111111111";
const mockProjectId = "22222222-2222-2222-2222-222222222222";
const mockValidToken =
  "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90";

vi.mock("@pillar/database", () => ({
  prisma: {
    project: {
      findFirst: vi.fn(),
      updateMany: vi.fn(),
    },
    photo: {
      findMany: vi.fn(),
    },
    task: {
      findMany: vi.fn(),
    },
    projectUpdate: {
      findMany: vi.fn(),
    },
    budgetItem: {
      findMany: vi.fn(),
    },
  },
  tenantContext: {
    getStore: vi.fn().mockReturnValue(undefined),
    run: vi.fn((_ctx: unknown, fn: () => unknown) => fn()),
  },
  withSystemRlsBypass: vi.fn((fn: () => unknown) => fn()),
}));

vi.mock("@pillar/config", () => ({
  serverConfig: {
    frontendUrl: "https://app.pillar.test",
  },
}));

describe("Client Portal Service — Token Hashing, Access Control & Public Views", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("enableClientAccess", () => {
    it("returns NOT_FOUND when project does not belong to tenant", async () => {
      (prisma.project.findFirst as any).mockResolvedValue(null);

      const result = await ClientPortalService.enableClientAccess(
        mockProjectId,
        mockTenantId,
      );

      expect(result).toEqual({ error: "NOT_FOUND" });
      expect(prisma.project.updateMany).not.toHaveBeenCalled();
    });

    it("stores SHA-256 hashed token in DB while returning raw 64-hex token and portalUrl", async () => {
      (prisma.project.findFirst as any).mockResolvedValue({
        id: mockProjectId,
      });
      (prisma.project.updateMany as any).mockResolvedValue({ count: 1 });

      const result = await ClientPortalService.enableClientAccess(
        mockProjectId,
        mockTenantId,
      );

      expect(result.error).toBeUndefined();
      expect(result.data?.clientAccessEnabled).toBe(true);
      expect(result.data?.accessToken).toMatch(/^[a-f0-9]{64}$/);
      expect(result.data?.portalUrl).toBe(
        `https://app.pillar.test/client/${result.data?.accessToken}`,
      );

      const expectedHash = hashToken(result.data!.accessToken);
      expect(expectedHash).not.toBe(result.data!.accessToken);
      expect(prisma.project.updateMany).toHaveBeenCalledWith({
        where: { id: mockProjectId, tenantId: mockTenantId },
        data: {
          clientAccessEnabled: true,
          clientAccessToken: expectedHash,
        },
      });
    });
  });

  describe("disableClientAccess", () => {
    it("clears token and disables client access scoped by tenantId", async () => {
      (prisma.project.updateMany as any).mockResolvedValue({ count: 1 });

      const result = await ClientPortalService.disableClientAccess(
        mockProjectId,
        mockTenantId,
      );

      expect(result).toEqual({ data: true });
      expect(prisma.project.updateMany).toHaveBeenCalledWith({
        where: { id: mockProjectId, tenantId: mockTenantId },
        data: { clientAccessEnabled: false, clientAccessToken: null },
      });
    });
  });

  describe("regenerateAccessToken", () => {
    it("returns NOT_FOUND if project is missing or client access is not enabled", async () => {
      (prisma.project.updateMany as any).mockResolvedValue({ count: 0 });

      const result = await ClientPortalService.regenerateAccessToken(
        mockProjectId,
        mockTenantId,
      );

      expect(result).toEqual({ error: "NOT_FOUND" });
      expect(prisma.project.updateMany).toHaveBeenCalledWith({
        where: {
          id: mockProjectId,
          tenantId: mockTenantId,
          clientAccessEnabled: true,
        },
        data: { clientAccessToken: expect.any(String) },
      });
    });

    it("rotates hashed token when client access is enabled", async () => {
      (prisma.project.updateMany as any).mockResolvedValue({ count: 1 });

      const result = await ClientPortalService.regenerateAccessToken(
        mockProjectId,
        mockTenantId,
      );

      expect(result.data?.clientAccessEnabled).toBe(true);
      expect(result.data?.accessToken).toMatch(/^[a-f0-9]{64}$/);
      expect(prisma.project.updateMany).toHaveBeenCalledWith({
        where: {
          id: mockProjectId,
          tenantId: mockTenantId,
          clientAccessEnabled: true,
        },
        data: { clientAccessToken: hashToken(result.data!.accessToken) },
      });
    });
  });

  describe("Token format short-circuit & public view queries", () => {
    it("short-circuits invalid token formats without querying Prisma", async () => {
      const malformedTokens = ["short-token", "z".repeat(64), "a1b2c3", ""];

      for (const badToken of malformedTokens) {
        const res = await ClientPortalService.getProjectOverview(badToken);
        expect(res).toEqual({ error: "INVALID_TOKEN" });
      }

      expect(await ClientPortalService.getProjectProgress("bad")).toEqual({
        error: "INVALID_TOKEN",
      });
      expect(await ClientPortalService.getProjectPhotos("bad")).toEqual({
        error: "INVALID_TOKEN",
      });
      expect(await ClientPortalService.getProjectTimeline("bad")).toEqual({
        error: "INVALID_TOKEN",
      });
      expect(await ClientPortalService.getProjectUpdates("bad")).toEqual({
        error: "INVALID_TOKEN",
      });
      expect(await ClientPortalService.getProjectBudget("bad")).toEqual({
        error: "INVALID_TOKEN",
      });
      expect(prisma.project.findFirst).not.toHaveBeenCalled();
    });

    it("getProjectOverview looks up hashed token and computes completion metrics", async () => {
      (prisma.project.findFirst as any).mockResolvedValue({
        id: mockProjectId,
        name: "Skyline Residences",
        status: "active",
        tenant: { name: "Apex Builders", logoUrl: null },
        tasks: [
          { id: "t1", status: "completed" },
          { id: "t2", status: "in_progress" },
          { id: "t3", status: "completed" },
          { id: "t4", status: "pending" },
        ],
      });

      const result =
        await ClientPortalService.getProjectOverview(mockValidToken);

      expect(result.error).toBeUndefined();
      expect(result.data?.metrics).toEqual({
        totalTasks: 4,
        completedTasks: 2,
        progressPercentage: 50,
      });
      expect(prisma.project.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            clientAccessToken: hashToken(mockValidToken),
            clientAccessEnabled: true,
          },
        }),
      );
    });

    it("getProjectProgress calculates status breakdown and sorts due-dated milestones", async () => {
      (prisma.project.findFirst as any).mockResolvedValue({
        id: mockProjectId,
        tasks: [
          {
            id: "t1",
            title: "Roofing",
            status: "pending",
            progressPercent: 0,
            dueDate: new Date("2026-06-15T00:00:00Z"),
          },
          {
            id: "t2",
            title: "Foundation",
            status: "completed",
            progressPercent: 100,
            dueDate: new Date("2026-02-01T00:00:00Z"),
          },
          {
            id: "t3",
            title: "General Cleanup",
            status: "in_progress",
            progressPercent: 40,
            dueDate: null,
          },
        ],
      });

      const result =
        await ClientPortalService.getProjectProgress(mockValidToken);

      expect(result.data).toEqual({
        overallProgress: 33,
        totalTasks: 3,
        completedTasks: 1,
        statusBreakdown: {
          pending: 1,
          in_progress: 1,
          completed: 1,
        },
        milestones: [
          {
            title: "Foundation",
            dueDate: new Date("2026-02-01T00:00:00Z"),
            status: "completed",
            progress: 100,
          },
          {
            title: "Roofing",
            dueDate: new Date("2026-06-15T00:00:00Z"),
            status: "pending",
            progress: 0,
          },
        ],
      });
    });

    it("getProjectPhotos restricts unknown categories to client-safe allowlist and caps limit", async () => {
      (prisma.project.findFirst as any).mockResolvedValue({
        id: mockProjectId,
      });
      (prisma.photo.findMany as any).mockResolvedValue([]);

      await ClientPortalService.getProjectPhotos(
        mockValidToken,
        "internal_defect",
        250,
      );

      expect(prisma.photo.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            projectId: mockProjectId,
            category: { in: ["progress", "completion"] },
          },
          take: 100,
        }),
      );
    });

    it("getProjectTimeline returns root timeline tasks ordered by startDate", async () => {
      (prisma.project.findFirst as any).mockResolvedValue({
        id: mockProjectId,
      });
      (prisma.task.findMany as any).mockResolvedValue([
        { id: "t1", title: "Phase 1", status: "completed" },
      ]);

      const result =
        await ClientPortalService.getProjectTimeline(mockValidToken);

      expect(result.data).toHaveLength(1);
      expect(prisma.task.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { projectId: mockProjectId, parentId: null },
          orderBy: { startDate: "asc" },
          take: 50,
        }),
      );
    });

    it("getProjectUpdates enforces client audience and tenant scoping with bounded limit", async () => {
      (prisma.project.findFirst as any).mockResolvedValue({
        id: mockProjectId,
        tenantId: mockTenantId,
      });
      (prisma.projectUpdate.findMany as any).mockResolvedValue([]);

      await ClientPortalService.getProjectUpdates(mockValidToken, 999);

      expect(prisma.projectUpdate.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            projectId: mockProjectId,
            tenantId: mockTenantId,
            audience: "client",
          },
          take: 50,
        }),
      );
    });

    it("getProjectBudget computes aggregate spend percentage and handles fallback budget estimation", async () => {
      (prisma.project.findFirst as any).mockResolvedValue({
        id: mockProjectId,
        budget: null,
        currency: "USD",
      });
      (prisma.budgetItem.findMany as any).mockResolvedValue([
        { estimatedCost: 60000, actualCost: 30000, category: "labor" },
        { estimatedCost: 40000, actualCost: 15000, category: "materials" },
      ]);

      const result = await ClientPortalService.getProjectBudget(mockValidToken);

      expect(result.data).toEqual({
        totalBudget: 100000,
        percentSpent: 45,
        isOnBudget: true,
        currency: "USD",
      });
    });
  });
});
