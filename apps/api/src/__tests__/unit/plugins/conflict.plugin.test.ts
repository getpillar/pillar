import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify, { FastifyInstance } from "fastify";
import {
  conflictPlugin,
  isConflicted,
  resolveModelFromUrl,
} from "@/plugins/conflict.plugin.js";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      task: {
        findFirst: vi.fn(),
      },
      rFI: {
        findFirst: vi.fn(),
      },
    },
  };
});

describe("Conflict Plugin Suite (Rank 18)", () => {
  describe("Utility Functions", () => {
    it("resolves model names correctly from URLs", () => {
      expect(resolveModelFromUrl("/api/v1/tasks/123")).toBe("task");
      expect(resolveModelFromUrl("/api/v1/rfis/456")).toBe("rFI");
      expect(
        resolveModelFromUrl("/api/v1/projects/789/change-orders/abc"),
      ).toBe("changeOrder");
      expect(resolveModelFromUrl("/api/v1/crm/leads/def")).toBe("lead");
      expect(resolveModelFromUrl("/unknown/path")).toBeUndefined();
    });

    it("evaluates conflict status correctly with grace period", () => {
      const baseTime = new Date("2026-09-08T10:00:00.000Z");
      const sameTime = new Date("2026-09-08T10:00:00.000Z");
      const slightlyNewerTime = new Date("2026-09-08T10:00:00.500Z"); // +500ms (within 1000ms grace)
      const significantlyNewerTime = new Date("2026-09-08T10:00:05.000Z"); // +5000ms (conflict)
      const olderTime = new Date("2026-09-08T09:59:00.000Z");

      expect(isConflicted(sameTime, baseTime)).toBe(false);
      expect(isConflicted(slightlyNewerTime, baseTime)).toBe(false);
      expect(isConflicted(significantlyNewerTime, baseTime)).toBe(true);
      expect(isConflicted(olderTime, baseTime)).toBe(false);
      expect(isConflicted(null, baseTime)).toBe(false);
      expect(isConflicted(baseTime, null)).toBe(false);
      expect(isConflicted("invalid", baseTime)).toBe(false);
    });
  });

  describe("Fastify Plugin Integration", () => {
    let app: FastifyInstance;

    beforeEach(async () => {
      vi.clearAllMocks();

      app = Fastify();
      app.decorateRequest("tenantId", "tenant-test-123");

      await app.register(conflictPlugin);

      app.patch("/api/v1/tasks/:id", async (_req, reply) => {
        return reply
          .status(200)
          .send({ success: true, message: "Task updated" });
      });

      app.put("/api/v1/tasks/:id/custom", async (_req, reply) => {
        const mockExisting = {
          id: "task-123",
          updatedAt: new Date("2026-09-08T12:00:00.000Z"),
        };
        if (reply.assertNotModified(mockExisting.updatedAt, mockExisting)) {
          return;
        }
        return reply
          .status(200)
          .send({ success: true, message: "Custom updated" });
      });

      await app.ready();
    });

    it("allows mutations without conditional headers to proceed normally", async () => {
      const response = await app.inject({
        method: "PATCH",
        url: "/api/v1/tasks/task-123",
        payload: { title: "New Title" },
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().success).toBe(true);
    });

    it("allows mutation when server record is not newer than client snapshot", async () => {
      const serverDate = new Date("2026-09-08T10:00:00.000Z");
      const clientDate = "2026-09-08T10:00:00.000Z";

      vi.mocked(prisma.task.findFirst).mockResolvedValueOnce({
        id: "task-123",
        updatedAt: serverDate,
      } as unknown as Awaited<ReturnType<typeof prisma.task.findFirst>>);

      const response = await app.inject({
        method: "PATCH",
        url: "/api/v1/tasks/task-123",
        headers: {
          "if-unmodified-since": clientDate,
        },
        payload: { title: "Updated" },
      });

      expect(response.statusCode).toBe(200);
    });

    it("returns 409 Conflict when server record has been modified more recently", async () => {
      const serverDate = new Date("2026-09-08T11:00:00.000Z");
      const clientDate = "2026-09-08T10:00:00.000Z";

      vi.mocked(prisma.task.findFirst).mockResolvedValueOnce({
        id: "task-123",
        updatedAt: serverDate,
      } as unknown as Awaited<ReturnType<typeof prisma.task.findFirst>>);

      const response = await app.inject({
        method: "PATCH",
        url: "/api/v1/tasks/task-123",
        headers: {
          "x-base-updated-at": clientDate,
        },
        payload: { title: "Conflicting Update" },
      });

      expect(response.statusCode).toBe(409);
      const body = response.json();
      expect(body.success).toBe(false);
      expect(body.error.code).toBe("CONFLICT");
      expect(body.error.message).toContain("Resource has been modified");
      expect(body.error.details.serverUpdatedAt).toBe(serverDate.toISOString());
      expect(body.error.details.clientUpdatedAt).toBe(
        new Date(clientDate).toISOString(),
      );
    });

    it("bypasses conflict check when x-force-override is true", async () => {
      const serverDate = new Date("2026-09-08T11:00:00.000Z");
      const clientDate = "2026-09-08T10:00:00.000Z";

      vi.mocked(prisma.task.findFirst).mockResolvedValueOnce({
        id: "task-123",
        updatedAt: serverDate,
      } as unknown as Awaited<ReturnType<typeof prisma.task.findFirst>>);

      const response = await app.inject({
        method: "PATCH",
        url: "/api/v1/tasks/task-123",
        headers: {
          "if-unmodified-since": clientDate,
          "x-force-override": "true",
        },
        payload: { title: "Force Update" },
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().success).toBe(true);
    });

    it("supports explicit reply.assertNotModified decorator", async () => {
      const clientOlder = "2026-09-08T10:00:00.000Z";

      const conflictRes = await app.inject({
        method: "PUT",
        url: "/api/v1/tasks/task-123/custom",
        headers: {
          "if-unmodified-since": clientOlder,
        },
      });

      expect(conflictRes.statusCode).toBe(409);
      expect(conflictRes.json().error.code).toBe("CONFLICT");

      const clientNewer = "2026-09-08T13:00:00.000Z";
      const successRes = await app.inject({
        method: "PUT",
        url: "/api/v1/tasks/task-123/custom",
        headers: {
          "if-unmodified-since": clientNewer,
        },
      });

      expect(successRes.statusCode).toBe(200);
    });
  });
});
