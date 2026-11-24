/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  basePrisma,
  tenantContext,
  MUTATION_OPERATIONS,
  dbExtensionDefinition,
  runInTransaction,
} from "@pillar/database";

describe("[PERF-01] Read-Path Database Optimization (Single Round-Trip)", () => {
  const TENANT_ID = "00000000-0000-0000-0000-000000000001";
  const USER_ID = "00000000-0000-0000-0000-000000000002";
  const allOperationsHandler =
    dbExtensionDefinition.query.$allModels.$allOperations;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe("MUTATION_OPERATIONS Specification", () => {
    it("should define exactly the write/mutation operations for engine-level RLS wrapping", () => {
      expect(MUTATION_OPERATIONS.has("create")).toBe(true);
      expect(MUTATION_OPERATIONS.has("createMany")).toBe(true);
      expect(MUTATION_OPERATIONS.has("update")).toBe(true);
      expect(MUTATION_OPERATIONS.has("updateMany")).toBe(true);
      expect(MUTATION_OPERATIONS.has("upsert")).toBe(true);
      expect(MUTATION_OPERATIONS.has("delete")).toBe(true);
      expect(MUTATION_OPERATIONS.has("deleteMany")).toBe(true);

      // Verify NO read operations are present
      expect(MUTATION_OPERATIONS.has("findMany")).toBe(false);
      expect(MUTATION_OPERATIONS.has("findFirst")).toBe(false);
      expect(MUTATION_OPERATIONS.has("findUnique")).toBe(false);
      expect(MUTATION_OPERATIONS.has("count")).toBe(false);
      expect(MUTATION_OPERATIONS.has("aggregate")).toBe(false);
      expect(MUTATION_OPERATIONS.has("groupBy")).toBe(false);
    });
  });

  describe("Acceptance Criteria: Pure Read Operations Bypass $transaction", () => {
    it("should execute findMany in 1 round-trip without acquiring an interactive transaction", async () => {
      const transactionSpy = vi.spyOn(basePrisma, "$transaction");
      const mockQuery = vi
        .fn()
        .mockResolvedValue([
          { id: "proj-1", tenantId: TENANT_ID, name: "Project Alpha" },
        ]);

      const result = await tenantContext.run(
        { tenantId: TENANT_ID, userId: USER_ID },
        async () => {
          return allOperationsHandler({
            model: "Project",
            operation: "findMany",
            args: { where: {} },
            query: mockQuery,
          });
        },
      );

      // PERF-01 Acceptance Criterion: Zero $transaction calls on read queries!
      expect(transactionSpy).not.toHaveBeenCalled();

      // Query executed directly via mockQuery in 1 round trip
      expect(mockQuery).toHaveBeenCalledTimes(1);

      // tenantMiddleware and softDeleteMiddleware properly injected filters into args
      expect(mockQuery).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId: TENANT_ID,
            deletedAt: null,
          }),
        }),
      );

      expect(result).toHaveLength(1);
    });

    it("should execute findFirst in 1 round-trip without acquiring an interactive transaction", async () => {
      const transactionSpy = vi.spyOn(basePrisma, "$transaction");
      const mockQuery = vi.fn().mockResolvedValue({
        id: "task-1",
        tenantId: TENANT_ID,
        title: "Foundation Inspection",
      });

      const result = await tenantContext.run(
        { tenantId: TENANT_ID, userId: USER_ID },
        async () => {
          return allOperationsHandler({
            model: "Task",
            operation: "findFirst",
            args: { where: { status: "COMPLETED" } },
            query: mockQuery,
          });
        },
      );

      expect(transactionSpy).not.toHaveBeenCalled();
      expect(mockQuery).toHaveBeenCalledTimes(1);
      expect(mockQuery).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId: TENANT_ID,
            status: "COMPLETED",
          }),
        }),
      );
      expect(result).toBeDefined();
    });

    it("should execute findUnique rewritten to findFirst without acquiring an interactive transaction", async () => {
      const transactionSpy = vi.spyOn(basePrisma, "$transaction");
      const findFirstSpy = vi
        .spyOn(basePrisma.changeOrder, "findFirst")
        .mockResolvedValue({
          id: "co-1",
          tenantId: TENANT_ID,
          coNumber: "CO-001",
        } as any);

      const mockQuery = vi.fn();

      const result = await tenantContext.run(
        { tenantId: TENANT_ID, userId: USER_ID },
        async () => {
          return allOperationsHandler({
            model: "ChangeOrder",
            operation: "findUnique",
            args: { where: { id: "co-1" } },
            query: mockQuery,
          });
        },
      );

      // No interactive transaction acquired
      expect(transactionSpy).not.toHaveBeenCalled();

      // Since findUnique is rewritten to findFirst by tenantMiddleware,
      // it delegates directly to basePrisma.changeOrder.findFirst in 1 round trip
      expect(findFirstSpy).toHaveBeenCalledTimes(1);
      expect(findFirstSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: "co-1",
            tenantId: TENANT_ID,
          }),
        }),
      );
      expect((result as any)?.coNumber).toBe("CO-001");
    });

    it("should execute count and aggregate without acquiring an interactive transaction", async () => {
      const transactionSpy = vi.spyOn(basePrisma, "$transaction");
      const mockQuery = vi.fn().mockResolvedValue(42);

      const result = await tenantContext.run(
        { tenantId: TENANT_ID, userId: USER_ID },
        async () => {
          return allOperationsHandler({
            model: "RFI",
            operation: "count",
            args: { where: {} },
            query: mockQuery,
          });
        },
      );

      expect(transactionSpy).not.toHaveBeenCalled();
      expect(mockQuery).toHaveBeenCalledTimes(1);
      expect(mockQuery).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ tenantId: TENANT_ID }),
        }),
      );
      expect(result).toBe(42);
    });
  });

  describe("Mutation Operations Retain Defense-in-Depth RLS Mini-Transactions", () => {
    it("should execute create within an isolated transaction with session RLS injection", async () => {
      const executedRawQueries: unknown[] = [];
      const mockRawTx = {
        $executeRaw: vi
          .fn()
          .mockImplementation(
            (_strings: TemplateStringsArray, ...values: unknown[]) => {
              executedRawQueries.push(...values);
              return Promise.resolve(1);
            },
          ),
        project: {
          create: vi.fn().mockResolvedValue({
            id: "proj-new",
            tenantId: TENANT_ID,
            name: "New Project",
          }),
        },
      };

      const transactionSpy = vi
        .spyOn(basePrisma, "$transaction")
        .mockImplementation(async (callback: any) => {
          return callback(mockRawTx);
        });

      const mockQuery = vi.fn();

      await tenantContext.run(
        { tenantId: TENANT_ID, userId: USER_ID },
        async () => {
          return allOperationsHandler({
            model: "Project",
            operation: "create",
            args: { data: { name: "New Project", projectType: "commercial" } },
            query: mockQuery,
          });
        },
      );

      // Mutation acquires mini-transaction for engine-level RLS
      expect(transactionSpy).toHaveBeenCalledTimes(1);
      expect(mockRawTx.$executeRaw).toHaveBeenCalled();
      expect(executedRawQueries).toContain(TENANT_ID);
      expect(executedRawQueries).toContain(USER_ID);
      expect(mockRawTx.project.create).toHaveBeenCalledTimes(1);
    });

    it("should execute update within an isolated transaction with session RLS injection", async () => {
      const executedRawQueries: unknown[] = [];
      const mockRawTx = {
        $executeRaw: vi
          .fn()
          .mockImplementation(
            (_strings: TemplateStringsArray, ...values: unknown[]) => {
              executedRawQueries.push(...values);
              return Promise.resolve(1);
            },
          ),
        task: {
          update: vi.fn().mockResolvedValue({
            id: "task-1",
            tenantId: TENANT_ID,
            title: "Updated Task",
          }),
        },
      };

      const transactionSpy = vi
        .spyOn(basePrisma, "$transaction")
        .mockImplementation(async (callback: any) => {
          return callback(mockRawTx);
        });

      const mockQuery = vi.fn();

      await tenantContext.run(
        { tenantId: TENANT_ID, userId: USER_ID },
        async () => {
          return allOperationsHandler({
            model: "Task",
            operation: "update",
            args: { where: { id: "task-1" }, data: { title: "Updated Task" } },
            query: mockQuery,
          });
        },
      );

      expect(transactionSpy).toHaveBeenCalledTimes(1);
      expect(executedRawQueries).toContain(TENANT_ID);
      expect(mockRawTx.task.update).toHaveBeenCalledTimes(1);
    });

    it("should execute delete within an isolated transaction with session RLS injection", async () => {
      const executedRawQueries: unknown[] = [];
      const mockRawTx = {
        $executeRaw: vi
          .fn()
          .mockImplementation(
            (_strings: TemplateStringsArray, ...values: unknown[]) => {
              executedRawQueries.push(...values);
              return Promise.resolve(1);
            },
          ),
        punchListItem: {
          update: vi.fn().mockResolvedValue({
            id: "punch-1",
            tenantId: TENANT_ID,
            deletedAt: new Date(),
          }),
        },
      };

      const transactionSpy = vi
        .spyOn(basePrisma, "$transaction")
        .mockImplementation(async (callback: any) => {
          return callback(mockRawTx);
        });

      const mockQuery = vi.fn();

      await tenantContext.run(
        { tenantId: TENANT_ID, userId: USER_ID },
        async () => {
          return allOperationsHandler({
            model: "PunchListItem",
            operation: "delete",
            args: { where: { id: "punch-1" } },
            query: mockQuery,
          });
        },
      );

      expect(transactionSpy).toHaveBeenCalledTimes(1);
      expect(executedRawQueries).toContain(TENANT_ID);
      // Soft-delete middleware rewrote delete to update
      expect(mockRawTx.punchListItem.update).toHaveBeenCalledTimes(1);
    });
  });

  describe("Explicit Transactions (runInTransaction)", () => {
    it("should not create nested mini-transactions when executing inside runInTransaction", async () => {
      let txExecuteRawCount = 0;
      const mockRawTx = {
        $executeRaw: vi.fn().mockImplementation(() => {
          txExecuteRawCount++;
          return Promise.resolve(1);
        }),
        $extends: vi.fn().mockReturnThis(),
        project: {
          findMany: vi.fn().mockResolvedValue([{ id: "p1" }]),
          create: vi.fn().mockResolvedValue({ id: "p2" }),
        },
      };

      const transactionSpy = vi
        .spyOn(basePrisma, "$transaction")
        .mockImplementation(async (callback: any) => {
          return callback(mockRawTx);
        });

      await tenantContext.run(
        { tenantId: TENANT_ID, userId: USER_ID },
        async () => {
          return runInTransaction(async (tx) => {
            // Executing both read and write inside explicit transaction
            await tx.project.findMany();
            await tx.project.create({ data: { name: "Nested" } as any });
          });
        },
      );

      // Only the 1 outer runInTransaction was executed
      expect(transactionSpy).toHaveBeenCalledTimes(1);
      // set_config called only once per parameter at start of outer transaction
      expect(txExecuteRawCount).toBe(2); // tenantId + userId
    });
  });
});
