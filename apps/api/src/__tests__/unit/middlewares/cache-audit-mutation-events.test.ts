import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  auditMiddleware,
  type PrismaMiddlewareParams,
  type MiddlewareContext,
} from "@pillar/database";
import { EventEmitter } from "node:events";

describe("Mutation Event Emission - Single Source of Truth (APP-1)", () => {
  let mockEventEmitter: EventEmitter;
  let emitSpy: ReturnType<typeof vi.spyOn>;
  let mockFindFirst: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockEventEmitter = new EventEmitter();
    emitSpy = vi.spyOn(mockEventEmitter, "emit");
    mockFindFirst = vi.fn();
  });

  const createMockParams = (
    operation: string,
    args: Record<string, unknown> = {},
    tenantId = "tenant-test-123",
    model = "Project",
    captureOldData?: boolean,
  ): PrismaMiddlewareParams => ({
    model,
    operation,
    args,
    query: vi.fn().mockResolvedValue({ id: "proj-1", name: "Test Project" }),
    context: {
      tenantId,
      userId: "user-456",
      dbEventEmitter: mockEventEmitter,
      tenantModels: ["Project"],
      softDeletableModels: ["Project"],
      captureOldData,
      basePrisma: {
        project: {
          findFirst: mockFindFirst,
        },
      } as unknown,
      dbLogger: {
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
        debug: vi.fn(),
      },
    } as unknown as MiddlewareContext,
    opToRun: operation,
    operationWasRewritten: false,
  });

  describe("auditMiddleware (sole emitter for mutation events)", () => {
    it("should emit 'mutation' event with complete audit payload on create", async () => {
      const params = createMockParams("create", {
        data: { name: "Hospital Tower" },
      });
      const createdRecord = {
        id: "proj-hospital",
        name: "Hospital Tower",
        tenantId: "tenant-test-123",
      };
      const next = vi.fn().mockResolvedValue(createdRecord);

      await auditMiddleware(params, next);

      expect(next).toHaveBeenCalledTimes(1);

      const mutationEmissions = emitSpy.mock.calls.filter(
        (call: [string | symbol, ...unknown[]]) => call[0] === "mutation",
      );

      // Must be emitted exactly once
      expect(mutationEmissions).toHaveLength(1);
      expect(mutationEmissions[0][1]).toEqual({
        model: "Project",
        operation: "create",
        tenantId: "tenant-test-123",
        userId: "user-456",
        recordId: "proj-hospital",
        oldData: null,
        newData: createdRecord,
      });
    });

    it("should emit 'mutation' event with complete metadata on delete and NOT call findFirst", async () => {
      const params = createMockParams("delete", {
        where: { id: "proj-to-delete" },
      });
      const deletedRecord = { id: "proj-to-delete", name: "Old Building" };
      const next = vi.fn().mockResolvedValue(deletedRecord);

      await auditMiddleware(params, next);

      expect(next).toHaveBeenCalledTimes(1);
      // Pre-fetch query was NOT executed - captured from delete return value directly
      expect(mockFindFirst).not.toHaveBeenCalled();

      const mutationEmissions = emitSpy.mock.calls.filter(
        (call: [string | symbol, ...unknown[]]) => call[0] === "mutation",
      );

      expect(mutationEmissions).toHaveLength(1);
      expect(mutationEmissions[0][1]).toEqual(
        expect.objectContaining({
          model: "Project",
          operation: "delete",
          tenantId: "tenant-test-123",
          userId: "user-456",
          recordId: "proj-to-delete",
          oldData: deletedRecord,
          newData: null,
        }),
      );
    });

    it("should skip findFirst pre-fetch query on update by default (APP-3 optimization)", async () => {
      const params = createMockParams("update", {
        where: { id: "proj-upd" },
        data: { name: "New Name" },
      });
      const updatedRecord = { id: "proj-upd", name: "New Name" };
      const next = vi.fn().mockResolvedValue(updatedRecord);

      await auditMiddleware(params, next);

      expect(next).toHaveBeenCalledTimes(1);
      // Zero pre-fetch query executed
      expect(mockFindFirst).not.toHaveBeenCalled();

      const mutationEmissions = emitSpy.mock.calls.filter(
        (call: [string | symbol, ...unknown[]]) => call[0] === "mutation",
      );

      expect(mutationEmissions).toHaveLength(1);
      expect(mutationEmissions[0][1]).toEqual({
        model: "Project",
        operation: "update",
        tenantId: "tenant-test-123",
        userId: "user-456",
        recordId: "proj-upd",
        oldData: null,
        newData: updatedRecord,
      });
    });

    it("should execute findFirst pre-fetch query on update when captureOldData is explicitly true", async () => {
      const params = createMockParams(
        "update",
        { where: { id: "proj-upd" }, data: { name: "New Name" } },
        "tenant-test-123",
        "Project",
        true, // captureOldData
      );
      const preExistingRecord = { id: "proj-upd", name: "Original Name" };
      mockFindFirst.mockResolvedValue(preExistingRecord);

      const updatedRecord = { id: "proj-upd", name: "New Name" };
      const next = vi.fn().mockResolvedValue(updatedRecord);

      await auditMiddleware(params, next);

      expect(next).toHaveBeenCalledTimes(1);
      expect(mockFindFirst).toHaveBeenCalledTimes(1);
      expect(mockFindFirst).toHaveBeenCalledWith({
        where: {
          id: "proj-upd",
          tenantId: "tenant-test-123",
          deletedAt: null,
        },
      });

      const mutationEmissions = emitSpy.mock.calls.filter(
        (call: [string | symbol, ...unknown[]]) => call[0] === "mutation",
      );

      expect(mutationEmissions).toHaveLength(1);
      expect(mutationEmissions[0][1]).toEqual({
        model: "Project",
        operation: "update",
        tenantId: "tenant-test-123",
        userId: "user-456",
        recordId: "proj-upd",
        oldData: preExistingRecord,
        newData: updatedRecord,
      });
    });

    it("should emit 'mutation' event for batch operations (createMany, updateMany, deleteMany)", async () => {
      for (const op of ["createMany", "updateMany", "deleteMany"]) {
        emitSpy.mockClear();
        const params = createMockParams(op, { where: { status: "DRAFT" } });
        const batchResult = { count: 5 };
        const next = vi.fn().mockResolvedValue(batchResult);

        await auditMiddleware(params, next);

        const mutationEmissions = emitSpy.mock.calls.filter(
          (call: [string | symbol, ...unknown[]]) => call[0] === "mutation",
        );

        expect(mutationEmissions).toHaveLength(1);
        expect(mutationEmissions[0][1]).toEqual(
          expect.objectContaining({
            model: "Project",
            operation: op,
            tenantId: "tenant-test-123",
          }),
        );
      }
    });

    it("should NOT emit 'mutation' event for read queries (findMany, findUnique)", async () => {
      for (const op of ["findMany", "findUnique", "findFirst", "count"]) {
        emitSpy.mockClear();
        const params = createMockParams(op, {
          where: { tenantId: "tenant-test-123" },
        });
        const next = vi.fn().mockResolvedValue([]);

        await auditMiddleware(params, next);

        const mutationEmissions = emitSpy.mock.calls.filter(
          (call: [string | symbol, ...unknown[]]) => call[0] === "mutation",
        );

        expect(mutationEmissions).toHaveLength(0);
      }
    });

    it("should NOT emit 'mutation' for internal audit log models (SystemAuditLog, ActivityLog)", async () => {
      for (const internalModel of ["SystemAuditLog", "ActivityLog"]) {
        emitSpy.mockClear();
        const params = createMockParams(
          "create",
          { data: { action: "TEST" } },
          "tenant-test-123",
          internalModel,
        );
        const next = vi.fn().mockResolvedValue({ id: "audit-1" });

        await auditMiddleware(params, next);

        const mutationEmissions = emitSpy.mock.calls.filter(
          (call: [string | symbol, ...unknown[]]) => call[0] === "mutation",
        );

        expect(mutationEmissions).toHaveLength(0);
      }
    });
  });
});
