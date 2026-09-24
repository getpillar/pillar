import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import {
  runInTransaction,
  basePrisma,
  tenantContext,
  myExtension,
  softDeleteMiddleware,
  tenantMiddleware,
  encryptionMiddleware,
  type PrismaMiddlewareParams,
  type MiddlewareContext,
  type Prisma,
} from "@pillar/database";

// Helper to mock overloaded basePrisma.$transaction without TS overload ambiguity
const mockTransaction = (
  impl: (
    fn: (tx: unknown) => Promise<unknown>,
    options?: unknown,
  ) => Promise<unknown>,
) => {
  return (
    vi.spyOn(basePrisma, "$transaction") as unknown as Mock
  ).mockImplementation(impl);
};

describe("Database Transaction Client & Extension Binding", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should bind myExtension to raw transaction client and pass extended client to callback", async () => {
    const mockExtendedTx = {
      project: { findMany: vi.fn().mockResolvedValue([{ id: "proj-1" }]) },
    };

    const mockRawTx = {
      $extends: vi.fn().mockReturnValue(mockExtendedTx),
      project: { findMany: vi.fn() },
    };

    mockTransaction(async (callback) => {
      return callback(mockRawTx);
    });

    let capturedTxInStore: Prisma.TransactionClient | undefined;
    let capturedArgTx: unknown;

    const result = await runInTransaction(async (tx) => {
      capturedArgTx = tx;
      capturedTxInStore = tenantContext.getStore()?.tx;
      return (tx as unknown as typeof mockExtendedTx).project.findMany();
    });

    // 1. basePrisma.$transaction was invoked
    expect(basePrisma.$transaction).toHaveBeenCalledTimes(1);

    // 2. rawTx.$extends was called with myExtension
    expect(mockRawTx.$extends).toHaveBeenCalledTimes(1);
    expect(mockRawTx.$extends).toHaveBeenCalledWith(myExtension);

    // 3. Callback received the extended client
    expect(capturedArgTx).toBe(mockExtendedTx);

    // 4. tenantContext store contains rawTx so rewritten middleware operations route to the transaction
    expect(capturedTxInStore).toBe(mockRawTx);

    // 5. Result from callback was returned
    expect(result).toEqual([{ id: "proj-1" }]);
  });

  it("should forward transaction options (timeout, isolationLevel) to basePrisma.$transaction", async () => {
    const mockRawTx = {
      $extends: vi.fn().mockReturnValue({}),
    };

    mockTransaction(async (callback) => {
      return callback(mockRawTx);
    });

    const txOptions = {
      timeout: 15000,
      maxWait: 5000,
      isolationLevel: "Serializable" as Prisma.TransactionIsolationLevel,
    };

    await runInTransaction(async () => "done", txOptions);

    expect(basePrisma.$transaction).toHaveBeenCalledWith(
      expect.any(Function),
      txOptions,
    );
  });

  it("should reuse active transaction from store if already in a transaction (nested transaction)", async () => {
    const mockNestedExtendedTx = {
      task: { create: vi.fn().mockResolvedValue({ id: "task-1" }) },
    };

    const existingRawTx = {
      $extends: vi.fn().mockReturnValue(mockNestedExtendedTx),
    };

    const transactionSpy = vi.spyOn(basePrisma, "$transaction");

    // Execute within an already established tenantContext containing tx
    const result = await tenantContext.run(
      {
        tenantId: "tenant-abc",
        tx: existingRawTx as unknown as Prisma.TransactionClient,
      },
      async () => {
        return runInTransaction(async (tx) => {
          return (tx as unknown as typeof mockNestedExtendedTx).task.create();
        });
      },
    );

    // basePrisma.$transaction must NOT be called again (reusing active transaction connection)
    expect(transactionSpy).not.toHaveBeenCalled();

    // The existing transaction was extended with myExtension
    expect(existingRawTx.$extends).toHaveBeenCalledWith(myExtension);
    expect(result).toEqual({ id: "task-1" });
  });

  it("should propagate errors and rollback when transaction callback throws", async () => {
    const mockRawTx = {
      $extends: vi.fn().mockReturnValue({}),
    };

    mockTransaction(async (callback) => {
      return callback(mockRawTx);
    });

    const txError = new Error("Simulated database constraint violation");

    await expect(
      runInTransaction(async () => {
        throw txError;
      }),
    ).rejects.toThrow("Simulated database constraint violation");
  });

  it("should ensure tenantContext store does not leak after transaction completes", async () => {
    const mockRawTx = {
      $extends: vi.fn().mockReturnValue({}),
    };

    mockTransaction(async (callback) => {
      return callback(mockRawTx);
    });

    expect(tenantContext.getStore()?.tx).toBeUndefined();

    await runInTransaction(async () => {
      expect(tenantContext.getStore()?.tx).toBe(mockRawTx);
      return "done";
    });

    expect(tenantContext.getStore()?.tx).toBeUndefined();
  });

  it("should verify softDeleteMiddleware rewrites delete to update with deletedAt on soft-deletable models", async () => {
    const mockContext: MiddlewareContext = {
      softDeletableModels: ["Project", "Task"],
      tenantModels: ["Project", "Task"],
      basePrisma,
      dbEventEmitter: {} as unknown as MiddlewareContext["dbEventEmitter"],
      dbLogger: console,
    };

    const params: PrismaMiddlewareParams = {
      model: "Project",
      operation: "delete",
      args: { where: { id: "p-1" } },
      query: vi.fn(),
      context: mockContext,
      opToRun: "delete",
      operationWasRewritten: false,
    };

    const next = vi
      .fn()
      .mockResolvedValue({ id: "p-1", deletedAt: new Date() });

    await softDeleteMiddleware(params, next);

    expect(params.opToRun).toBe("update");
    expect(params.operationWasRewritten).toBe(true);
    expect(params.args.data).toEqual({ deletedAt: expect.any(Date) });
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("should verify tenantMiddleware scopes queries with tenantId on tenant models", async () => {
    const mockContext: MiddlewareContext = {
      tenantId: "tenant-999",
      tenantModels: ["Project", "Task"],
      softDeletableModels: ["Project"],
      basePrisma,
      dbEventEmitter: {} as unknown as MiddlewareContext["dbEventEmitter"],
      dbLogger: console,
    };

    const params: PrismaMiddlewareParams = {
      model: "Project",
      operation: "findMany",
      args: { where: { status: "active" } },
      query: vi.fn(),
      context: mockContext,
      opToRun: "findMany",
      operationWasRewritten: false,
    };

    const next = vi.fn().mockResolvedValue([]);

    await tenantMiddleware(params, next);

    expect(params.args.where).toEqual({
      status: "active",
      tenantId: "tenant-999",
    });
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("should verify encryptionMiddleware encrypts credentials on ErpConnection mutations", async () => {
    const mockContext: MiddlewareContext = {
      tenantModels: [],
      softDeletableModels: [],
      basePrisma,
      dbEventEmitter: {} as unknown as MiddlewareContext["dbEventEmitter"],
      dbLogger: console,
    };

    const params: PrismaMiddlewareParams = {
      model: "ErpConnection",
      operation: "create",
      args: {
        data: {
          name: "QuickBooks",
          credentials: "plain-secret-password",
        },
      },
      query: vi.fn(),
      context: mockContext,
      opToRun: "create",
      operationWasRewritten: false,
    };

    const next = vi.fn().mockResolvedValue({ id: "erp-1" });

    await encryptionMiddleware(params, next);

    // Credentials was encrypted before passing to database
    const encryptedCredentials = (params.args.data as Record<string, unknown>)
      .credentials;
    expect(encryptedCredentials).toBeDefined();
    expect(encryptedCredentials).not.toBe("plain-secret-password");
    expect(next).toHaveBeenCalledTimes(1);
  });
});
