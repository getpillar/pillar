import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import {
  runInTransaction,
  createTransactionClient,
  basePrisma,
  tenantContext,
  myExtension,
  softDeleteMiddleware,
  tenantMiddleware,
  encryptionMiddleware,
  dbEventEmitter,
  DEFAULT_MAX_FIND_MANY_TAKE,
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

  describe("Interactive Transactions without $extends (Prisma 5+ TransactionClient Proxy)", () => {
    const TENANT_ID = "00000000-1111-2222-3333-444444444444";
    const USER_ID = "user-transactor-99";

    it("should route findMany through tenantMiddleware and softDeleteMiddleware when rawTx has no $extends", async () => {
      const mockRawTx = {
        $executeRaw: vi.fn().mockResolvedValue(1),
        project: {
          findMany: vi
            .fn()
            .mockResolvedValue([{ id: "proj-1", name: "Tower A" }]),
        },
      };

      mockTransaction(async (callback) => {
        return callback(mockRawTx);
      });

      const result = await tenantContext.run(
        { tenantId: TENANT_ID, userId: USER_ID },
        async () => {
          return runInTransaction(async (tx) => {
            return (tx as unknown as typeof mockRawTx).project.findMany({
              where: { status: "ACTIVE" },
            });
          });
        },
      );

      expect(basePrisma.$transaction).toHaveBeenCalledTimes(1);
      expect(mockRawTx.project.findMany).toHaveBeenCalledTimes(1);

      // Verify tenantMiddleware injected tenantId, softDeleteMiddleware injected deletedAt: null, and paginationSafetyMiddleware injected take limit
      expect(mockRawTx.project.findMany).toHaveBeenCalledWith({
        where: {
          status: "ACTIVE",
          tenantId: TENANT_ID,
          deletedAt: null,
        },
        take: DEFAULT_MAX_FIND_MANY_TAKE,
      });

      expect(result).toEqual([{ id: "proj-1", name: "Tower A" }]);
    });

    it("should rewrite findUnique to findFirst and inject tenantId on tx without $extends", async () => {
      const mockRawTx = {
        $executeRaw: vi.fn().mockResolvedValue(1),
        project: {
          findUnique: vi.fn(),
          findFirst: vi
            .fn()
            .mockResolvedValue({ id: "proj-1", tenantId: TENANT_ID }),
        },
      };

      mockTransaction(async (callback) => {
        return callback(mockRawTx);
      });

      const result = await tenantContext.run(
        { tenantId: TENANT_ID, userId: USER_ID },
        async () => {
          return runInTransaction(async (tx) => {
            return (tx as unknown as typeof mockRawTx).project.findUnique({
              where: { id: "proj-1" },
            } as never);
          });
        },
      );

      // findUnique was rewritten to findFirst with tenantId & deletedAt: null
      expect(mockRawTx.project.findFirst).toHaveBeenCalledTimes(1);
      expect(mockRawTx.project.findFirst).toHaveBeenCalledWith({
        where: {
          id: "proj-1",
          tenantId: TENANT_ID,
          deletedAt: null,
        },
      });
      expect(mockRawTx.project.findUnique).not.toHaveBeenCalled();
      expect(result).toEqual({ id: "proj-1", tenantId: TENANT_ID });
    });

    it("should rewrite delete to update with deletedAt on soft-deletable models on tx without $extends", async () => {
      const mockRawTx = {
        $executeRaw: vi.fn().mockResolvedValue(1),
        project: {
          delete: vi.fn(),
          update: vi.fn().mockResolvedValue({
            id: "proj-del",
            tenantId: TENANT_ID,
            deletedAt: new Date(),
          }),
        },
      };

      mockTransaction(async (callback) => {
        return callback(mockRawTx);
      });

      await tenantContext.run(
        { tenantId: TENANT_ID, userId: USER_ID },
        async () => {
          return runInTransaction(async (tx) => {
            return (tx as unknown as typeof mockRawTx).project.delete({
              where: { id: "proj-del" },
            } as never);
          });
        },
      );

      // delete was rewritten to update with deletedAt timestamp
      expect(mockRawTx.project.update).toHaveBeenCalledTimes(1);
      expect(mockRawTx.project.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: "proj-del",
            tenantId: TENANT_ID,
          }),
          data: expect.objectContaining({
            deletedAt: expect.any(Date),
          }),
        }),
      );
      expect(mockRawTx.project.delete).not.toHaveBeenCalled();
    });

    it("should encrypt credentials on ErpConnection mutations inside tx without $extends", async () => {
      const mockRawTx = {
        $executeRaw: vi.fn().mockResolvedValue(1),
        erpConnection: {
          create: vi
            .fn()
            .mockImplementation((args: { data: Record<string, unknown> }) =>
              Promise.resolve({ id: "erp-tx-1", ...args.data }),
            ),
        },
      };

      mockTransaction(async (callback) => {
        return callback(mockRawTx);
      });

      await tenantContext.run(
        { tenantId: TENANT_ID, userId: USER_ID },
        async () => {
          return runInTransaction(async (tx) => {
            return (tx as unknown as typeof mockRawTx).erpConnection.create({
              data: {
                name: "Sage",
                credentials: "super-secret-erp-key",
              },
            });
          });
        },
      );

      expect(mockRawTx.erpConnection.create).toHaveBeenCalledTimes(1);
      const passedData =
        mockRawTx.erpConnection.create.mock.calls[0]?.[0]?.data;
      expect(passedData.credentials).toBeDefined();
      expect(passedData.credentials).not.toBe("super-secret-erp-key");
    });

    it("should emit audit:log and mutation events on dbEventEmitter for mutations inside tx without $extends", async () => {
      const auditLogSpy = vi.fn();
      const mutationSpy = vi.fn();
      dbEventEmitter.on("audit:log", auditLogSpy);
      dbEventEmitter.on("mutation", mutationSpy);

      const mockRawTx = {
        $executeRaw: vi.fn().mockResolvedValue(1),
        project: {
          create: vi.fn().mockResolvedValue({
            id: "proj-new-1",
            tenantId: TENANT_ID,
            name: "Audit Site",
          }),
        },
      };

      mockTransaction(async (callback) => {
        return callback(mockRawTx);
      });

      try {
        await tenantContext.run(
          { tenantId: TENANT_ID, userId: USER_ID },
          async () => {
            return runInTransaction(async (tx) => {
              return (tx as unknown as typeof mockRawTx).project.create({
                data: { name: "Audit Site" },
              });
            });
          },
        );

        expect(auditLogSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            tenantId: TENANT_ID,
            userId: USER_ID,
            action: "create",
            model: "Project",
            recordId: "proj-new-1",
          }),
        );
        expect(mutationSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            model: "Project",
            operation: "create",
            tenantId: TENANT_ID,
          }),
        );
      } finally {
        dbEventEmitter.off("audit:log", auditLogSpy);
        dbEventEmitter.off("mutation", mutationSpy);
      }
    });

    it("should transparently pass through $executeRaw and $queryRaw to rawTx", async () => {
      const mockRawTx = {
        $executeRaw: vi.fn().mockResolvedValue(42),
        $queryRaw: vi.fn().mockResolvedValue([{ version: "16.1" }]),
      };

      mockTransaction(async (callback) => {
        return callback(mockRawTx);
      });

      const result = await runInTransaction(async (tx) => {
        const execRes = await tx.$executeRaw`DELETE FROM temp_table`;
        const queryRes = await tx.$queryRaw`SELECT version()`;
        return { execRes, queryRes };
      });

      expect(mockRawTx.$executeRaw).toHaveBeenCalled();
      expect(mockRawTx.$queryRaw).toHaveBeenCalled();
      expect(result.execRes).toBe(42);
      expect(result.queryRes).toEqual([{ version: "16.1" }]);
    });

    it("should enforce middlewares in nested runInTransaction calls when rawTx has no $extends", async () => {
      const mockRawTx = {
        $executeRaw: vi.fn().mockResolvedValue(1),
        task: {
          findMany: vi.fn().mockResolvedValue([{ id: "task-1" }]),
        },
      };

      const transactionSpy = mockTransaction(async (callback) => {
        return callback(mockRawTx);
      });

      await tenantContext.run(
        { tenantId: TENANT_ID, userId: USER_ID },
        async () => {
          return runInTransaction(async (_outerTx) => {
            // Nested runInTransaction call
            return runInTransaction(async (innerTx) => {
              return (innerTx as unknown as typeof mockRawTx).task.findMany({
                where: { status: "PENDING" },
              });
            });
          });
        },
      );

      // basePrisma.$transaction called only once (reusing active transaction)
      expect(transactionSpy).toHaveBeenCalledTimes(1);

      // Inner query still routed through middlewares
      expect(mockRawTx.task.findMany).toHaveBeenCalledWith({
        where: {
          status: "PENDING",
          tenantId: TENANT_ID,
          deletedAt: null,
        },
        take: DEFAULT_MAX_FIND_MANY_TAKE,
      });
    });

    it("createTransactionClient directly wraps raw transaction client and intercepts calls", async () => {
      const mockRawTx = {
        $executeRaw: vi.fn().mockResolvedValue(1),
        project: {
          findMany: vi.fn().mockResolvedValue([{ id: "direct-1" }]),
        },
      };

      const wrapped = createTransactionClient(
        mockRawTx as unknown as Prisma.TransactionClient,
      );

      await tenantContext.run({ tenantId: "tenant-direct" }, async () => {
        const res = await (
          wrapped as unknown as typeof mockRawTx
        ).project.findMany();
        expect(res).toEqual([{ id: "direct-1" }]);
      });

      expect(mockRawTx.project.findMany).toHaveBeenCalledWith({
        where: {
          tenantId: "tenant-direct",
          deletedAt: null,
        },
        take: DEFAULT_MAX_FIND_MANY_TAKE,
      });
    });
  });
});
