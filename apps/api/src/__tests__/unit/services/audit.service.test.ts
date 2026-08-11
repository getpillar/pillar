import { describe, it, expect, vi, beforeEach } from "vitest";
import { AuditService } from "../../../modules/audit/services/audit.service.js";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => ({
  prisma: {
    systemAuditLog: {
      findMany: vi.fn(),
      count: vi.fn(),
    },
  },
}));

describe("AuditService Unit Tests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("listAuditLogs", () => {
    it("should query systemAuditLog with correct filters and pagination", async () => {
      const mockItems = [
        {
          id: "audit-1",
          tenantId: "tenant-100",
          userId: "user-1",
          action: "update",
          model: "Project",
          recordId: "proj-1",
          oldData: { name: "Old Project Name" },
          newData: { name: "New Project Name" },
          createdAt: new Date("2026-08-01"),
          user: { id: "user-1", name: "John PM", email: "john@pillar.com" },
        },
      ];

      vi.mocked(prisma.systemAuditLog.findMany).mockResolvedValue(
        mockItems as unknown as Awaited<
          ReturnType<typeof prisma.systemAuditLog.findMany>
        >,
      );
      vi.mocked(prisma.systemAuditLog.count).mockResolvedValue(1);

      const result = await AuditService.listAuditLogs("tenant-100", {
        model: "Project",
        action: "update",
        page: 1,
        limit: 10,
      });

      expect(prisma.systemAuditLog.findMany).toHaveBeenCalledWith({
        where: {
          tenantId: "tenant-100",
          model: "Project",
          action: "update",
        },
        orderBy: { createdAt: "desc" },
        skip: 0,
        take: 10,
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      });

      expect(result.items).toHaveLength(1);
      expect(result.pagination).toEqual({
        page: 1,
        limit: 10,
        total: 1,
        totalPages: 1,
      });
    });
  });

  describe("getRecordHistory", () => {
    it("should calculate field diffs between oldData and newData for a specific record", async () => {
      const mockLogs = [
        {
          id: "audit-2",
          tenantId: "tenant-100",
          userId: "user-2",
          action: "update",
          model: "Task",
          recordId: "task-99",
          oldData: {
            status: "todo",
            priority: "medium",
            title: "Pour Foundation",
          },
          newData: {
            status: "in_progress",
            priority: "high",
            title: "Pour Foundation",
          },
          createdAt: new Date("2026-08-02"),
          user: { name: "Alice Inspector", email: "alice@pillar.com" },
        },
      ];

      vi.mocked(prisma.systemAuditLog.findMany).mockResolvedValue(
        mockLogs as unknown as Awaited<
          ReturnType<typeof prisma.systemAuditLog.findMany>
        >,
      );

      const diffs = await AuditService.getRecordHistory(
        "tenant-100",
        "Task",
        "task-99",
      );

      expect(diffs).toHaveLength(1);
      expect(diffs[0]?.changes).toEqual([
        { field: "status", oldValue: "todo", newValue: "in_progress" },
        { field: "priority", oldValue: "medium", newValue: "high" },
      ]);
    });
  });

  describe("exportAuditLogsCsv", () => {
    it("should format audit log items into CSV standard output", async () => {
      const mockItems = [
        {
          id: "audit-3",
          tenantId: "tenant-100",
          userId: "user-1",
          action: "create",
          model: "RFI",
          recordId: "rfi-5",
          oldData: null,
          newData: { subject: "Foundation Structural Detail" },
          createdAt: new Date("2026-08-03T10:00:00Z"),
          user: { name: "Bob Builder", email: "bob@pillar.com" },
        },
      ];

      vi.mocked(prisma.systemAuditLog.findMany).mockResolvedValue(
        mockItems as unknown as Awaited<
          ReturnType<typeof prisma.systemAuditLog.findMany>
        >,
      );
      vi.mocked(prisma.systemAuditLog.count).mockResolvedValue(1);

      const csv = await AuditService.exportAuditLogsCsv("tenant-100", {
        page: 1,
        limit: 20,
      });

      expect(csv).toContain(
        "Log ID,Timestamp,Action,Model,Record ID,User Name,User Email",
      );
      expect(csv).toContain('"audit-3"');
      expect(csv).toContain('"create"');
      expect(csv).toContain('"RFI"');
      expect(csv).toContain('"Bob Builder"');
    });
  });
});
