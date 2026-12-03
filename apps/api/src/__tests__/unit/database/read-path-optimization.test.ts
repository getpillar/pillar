/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  basePrisma,
  tenantContext,
  MUTATION_OPERATIONS,
  dbExtensionDefinition,
  runInTransaction,
} from "@pillar/database";

describe("[SEC-03] Read & Write Path RLS GUC Enforcement (Single-Roundtrip Batched set_config)", () => {
  const TENANT_ID = "00000000-0000-0000-0000-000000000001";
  const USER_ID = "00000000-0000-0000-0000-000000000002";
  const allOperationsHandler =
    dbExtensionDefinition.query.$allModels.$allOperations;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe("MUTATION_OPERATIONS Specification", () => {
    it("retains MUTATION_OPERATIONS classification for write audit/middleware checks", () => {
      expect(MUTATION_OPERATIONS.has("create")).toBe(true);
      expect(MUTATION_OPERATIONS.has("createMany")).toBe(true);
      expect(MUTATION_OPERATIONS.has("update")).toBe(true);
      expect(MUTATION_OPERATIONS.has("updateMany")).toBe(true);
      expect(MUTATION_OPERATIONS.has("upsert")).toBe(true);
      expect(MUTATION_OPERATIONS.has("delete")).toBe(true);
      expect(MUTATION_OPERATIONS.has("deleteMany")).toBe(true);

      expect(MUTATION_OPERATIONS.has("findMany")).toBe(false);
      expect(MUTATION_OPERATIONS.has("findFirst")).toBe(false);
      expect(MUTATION_OPERATIONS.has("findUnique")).toBe(false);
      expect(MUTATION_OPERATIONS.has("count")).toBe(false);
      expect(MUTATION_OPERATIONS.has("aggregate")).toBe(false);
      expect(MUTATION_OPERATIONS.has("groupBy")).toBe(false);
    });
  });

  describe("Read Operations Enforce Engine-Level RLS GUC Context via Batched set_config", () => {
    it("wraps findMany in an RLS transaction with a single batched set_config call and injects where filters", async () => {
      const executeRawCalls: Array<{ sql: string; values: unknown[] }> = [];
      const mockRawTx = {
        $executeRaw: vi.fn(
          (strings: TemplateStringsArray, ...values: unknown[]) => {
            executeRawCalls.push({ sql: strings.join("?"), values });
            return Promise.resolve(1);
          },
        ),
        project: {
          findMany: vi
            .fn()
            .mockResolvedValue([
              { id: "proj-1", tenantId: TENANT_ID, name: "Project Alpha" },
            ]),
        },
      };

      const transactionSpy = vi
        .spyOn(basePrisma, "$transaction")
        .mockImplementation(async (callback: any) => callback(mockRawTx));
      const mockQuery = vi.fn();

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

      expect(transactionSpy).toHaveBeenCalledTimes(1);
      // Both app.current_tenant_id and app.current_user_id set in 1 SQL round-trip
      expect(executeRawCalls).toHaveLength(1);
      expect(executeRawCalls[0]?.sql).toContain(
        "set_config('app.current_tenant_id'",
      );
      expect(executeRawCalls[0]?.sql).toContain(
        "set_config('app.current_user_id'",
      );
      expect(executeRawCalls[0]?.values).toEqual([TENANT_ID, USER_ID]);

      expect(mockRawTx.project.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId: TENANT_ID,
            deletedAt: null,
          }),
        }),
      );
      expect(result).toHaveLength(1);
    });

    it("wraps findFirst in an RLS transaction and preserves query filters", async () => {
      const executeRawValues: unknown[] = [];
      const mockRawTx = {
        $executeRaw: vi.fn(
          (_strings: TemplateStringsArray, ...values: unknown[]) => {
            executeRawValues.push(...values);
            return Promise.resolve(1);
          },
        ),
        task: {
          findFirst: vi.fn().mockResolvedValue({
            id: "task-1",
            tenantId: TENANT_ID,
            title: "Foundation Inspection",
          }),
        },
      };

      const transactionSpy = vi
        .spyOn(basePrisma, "$transaction")
        .mockImplementation(async (callback: any) => callback(mockRawTx));

      const result = await tenantContext.run(
        { tenantId: TENANT_ID, userId: USER_ID },
        async () => {
          return allOperationsHandler({
            model: "Task",
            operation: "findFirst",
            args: { where: { status: "COMPLETED" } },
            query: vi.fn(),
          });
        },
      );

      expect(transactionSpy).toHaveBeenCalledTimes(1);
      expect(executeRawValues).toEqual([TENANT_ID, USER_ID]);
      expect(mockRawTx.task.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId: TENANT_ID,
            status: "COMPLETED",
          }),
        }),
      );
      expect(result).toBeDefined();
    });

    it("rewrites findUnique to findFirst inside the RLS transaction", async () => {
      const mockRawTx = {
        $executeRaw: vi.fn().mockResolvedValue(1),
        changeOrder: {
          findFirst: vi.fn().mockResolvedValue({
            id: "co-1",
            tenantId: TENANT_ID,
            coNumber: "CO-001",
          }),
        },
      };

      const transactionSpy = vi
        .spyOn(basePrisma, "$transaction")
        .mockImplementation(async (callback: any) => callback(mockRawTx));

      const result = await tenantContext.run(
        { tenantId: TENANT_ID, userId: USER_ID },
        async () => {
          return allOperationsHandler({
            model: "ChangeOrder",
            operation: "findUnique",
            args: { where: { id: "co-1" } },
            query: vi.fn(),
          });
        },
      );

      expect(transactionSpy).toHaveBeenCalledTimes(1);
      expect(mockRawTx.changeOrder.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: "co-1",
            tenantId: TENANT_ID,
          }),
        }),
      );
      expect((result as any)?.coNumber).toBe("CO-001");
    });

    it("wraps count inside an RLS transaction with tenantId scoping", async () => {
      const mockRawTx = {
        $executeRaw: vi.fn().mockResolvedValue(1),
        rFI: {
          count: vi.fn().mockResolvedValue(42),
        },
      };

      const transactionSpy = vi
        .spyOn(basePrisma, "$transaction")
        .mockImplementation(async (callback: any) => callback(mockRawTx));

      const result = await tenantContext.run(
        { tenantId: TENANT_ID, userId: USER_ID },
        async () => {
          return allOperationsHandler({
            model: "RFI",
            operation: "count",
            args: { where: {} },
            query: vi.fn(),
          });
        },
      );

      expect(transactionSpy).toHaveBeenCalledTimes(1);
      expect(mockRawTx.rFI.count).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ tenantId: TENANT_ID }),
        }),
      );
      expect(result).toBe(42);
    });

    it("injects app.current_user_id for userId-scoped TenantMembership lookups prior to tenant selection", async () => {
      const executeRawCalls: Array<{ sql: string; values: unknown[] }> = [];
      const mockRawTx = {
        $executeRaw: vi.fn(
          (strings: TemplateStringsArray, ...values: unknown[]) => {
            executeRawCalls.push({ sql: strings.join("?"), values });
            return Promise.resolve(1);
          },
        ),
        tenantMembership: {
          findMany: vi.fn().mockResolvedValue([{ id: "mem-1" }]),
        },
      };

      vi.spyOn(basePrisma, "$transaction").mockImplementation(
        async (callback: any) => callback(mockRawTx),
      );

      await tenantContext.run({ userId: USER_ID }, async () => {
        return allOperationsHandler({
          model: "TenantMembership",
          operation: "findMany",
          args: { where: { userId: USER_ID } },
          query: vi.fn(),
        });
      });

      expect(executeRawCalls).toHaveLength(1);
      expect(executeRawCalls[0]?.sql).toContain(
        "set_config('app.current_user_id'",
      );
      expect(executeRawCalls[0]?.values).toEqual([USER_ID]);
    });
  });

  describe("Mutation Operations Retain Defense-in-Depth RLS Mini-Transactions", () => {
    it("should execute create within an isolated transaction with batched session RLS injection", async () => {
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
        .mockImplementation(async (callback: any) => callback(mockRawTx));

      await tenantContext.run(
        { tenantId: TENANT_ID, userId: USER_ID },
        async () => {
          return allOperationsHandler({
            model: "Project",
            operation: "create",
            args: { data: { name: "New Project", projectType: "commercial" } },
            query: vi.fn(),
          });
        },
      );

      expect(transactionSpy).toHaveBeenCalledTimes(1);
      expect(mockRawTx.$executeRaw).toHaveBeenCalledTimes(1);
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
        .mockImplementation(async (callback: any) => callback(mockRawTx));

      await tenantContext.run(
        { tenantId: TENANT_ID, userId: USER_ID },
        async () => {
          return allOperationsHandler({
            model: "Task",
            operation: "update",
            args: { where: { id: "task-1" }, data: { title: "Updated Task" } },
            query: vi.fn(),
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
        .mockImplementation(async (callback: any) => callback(mockRawTx));

      await tenantContext.run(
        { tenantId: TENANT_ID, userId: USER_ID },
        async () => {
          return allOperationsHandler({
            model: "PunchListItem",
            operation: "delete",
            args: { where: { id: "punch-1" } },
            query: vi.fn(),
          });
        },
      );

      expect(transactionSpy).toHaveBeenCalledTimes(1);
      expect(executedRawQueries).toContain(TENANT_ID);
      expect(mockRawTx.punchListItem.update).toHaveBeenCalledTimes(1);
    });
  });

  describe("Explicit Transactions (runInTransaction)", () => {
    it("should not create nested mini-transactions when executing reads and writes inside runInTransaction", async () => {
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
        .mockImplementation(async (callback: any) => callback(mockRawTx));

      await tenantContext.run(
        { tenantId: TENANT_ID, userId: USER_ID },
        async () => {
          return runInTransaction(async (tx) => {
            await tx.project.findMany();
            await tx.project.create({ data: { name: "Nested" } as any });
          });
        },
      );

      expect(transactionSpy).toHaveBeenCalledTimes(1);
      expect(txExecuteRawCount).toBe(2); // tenantId + userId once at start of outer tx
    });
  });
});
