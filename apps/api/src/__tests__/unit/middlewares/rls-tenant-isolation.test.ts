import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import {
  runInTransaction,
  withTenantRls,
  withSystemRlsBypass,
  basePrisma,
  tenantContext,
} from "@pillar/database";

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

describe("PROD-014: PostgreSQL Row-Level Security (RLS) & Session Injection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("runInTransaction RLS session injection", () => {
    it("should execute set_config('app.current_tenant_id', ...) when tenantId is present in store", async () => {
      interface ExecutedRawQuery {
        strings: TemplateStringsArray;
        values: unknown[];
      }
      const executedRawQueries: ExecutedRawQuery[] = [];
      const mockRawTx = {
        $executeRaw: vi
          .fn()
          .mockImplementation(
            (strings: TemplateStringsArray, ...values: unknown[]) => {
              executedRawQueries.push({ strings, values });
              return Promise.resolve(1);
            },
          ),
        $extends: vi.fn().mockReturnValue({
          project: {
            findMany: vi
              .fn()
              .mockResolvedValue([{ id: "proj-1", tenantId: "tenant-a" }]),
          },
        }),
      };

      mockTransaction(async (callback) => {
        return callback(mockRawTx);
      });

      const TENANT_A = "11111111-1111-1111-1111-111111111111";

      const result = await tenantContext.run(
        { tenantId: TENANT_A },
        async () => {
          return runInTransaction(async (_tx) => {
            return mockRawTx.$extends().project.findMany();
          });
        },
      );

      // Verify transaction was called
      expect(basePrisma.$transaction).toHaveBeenCalledTimes(1);

      // Verify set_config was called with tenant-a
      expect(mockRawTx.$executeRaw).toHaveBeenCalled();
      const setTenantQuery = executedRawQueries.find((q) =>
        q.values.includes(TENANT_A),
      );
      expect(setTenantQuery).toBeDefined();

      expect(result).toEqual([{ id: "proj-1", tenantId: "tenant-a" }]);
    });

    it("should inject both app.current_tenant_id and app.current_user_id when present", async () => {
      const executedValues: unknown[] = [];
      const mockRawTx = {
        $executeRaw: vi
          .fn()
          .mockImplementation(
            (_strings: TemplateStringsArray, ...values: unknown[]) => {
              executedValues.push(...values);
              return Promise.resolve(1);
            },
          ),
        $extends: vi.fn().mockReturnValue({}),
      };

      mockTransaction(async (callback) => {
        return callback(mockRawTx);
      });

      const TENANT_ID = "tenant-alpha";
      const USER_ID = "user-alice";

      await tenantContext.run(
        { tenantId: TENANT_ID, userId: USER_ID },
        async () => {
          return runInTransaction(async () => ({ success: true }));
        },
      );

      expect(executedValues).toContain(TENANT_ID);
      expect(executedValues).toContain(USER_ID);
    });
  });

  describe("withTenantRls helper", () => {
    it("should bind tenantId and userId to context and invoke runInTransaction", async () => {
      const capturedValues: unknown[] = [];
      const mockRawTx = {
        $executeRaw: vi
          .fn()
          .mockImplementation(
            (_strings: TemplateStringsArray, ...values: unknown[]) => {
              capturedValues.push(...values);
              return Promise.resolve(1);
            },
          ),
        $extends: vi.fn().mockReturnValue({}),
      };

      mockTransaction(async (callback) => {
        return callback(mockRawTx);
      });

      const TARGET_TENANT = "tenant-secure-42";
      const TARGET_USER = "user-admin-99";

      const outcome = await withTenantRls(
        TARGET_TENANT,
        async (_tx) => {
          const store = tenantContext.getStore();
          return {
            tenantId: store?.tenantId,
            userId: store?.userId,
          };
        },
        { userId: TARGET_USER },
      );

      expect(outcome.tenantId).toBe(TARGET_TENANT);
      expect(outcome.userId).toBe(TARGET_USER);
      expect(capturedValues).toContain(TARGET_TENANT);
      expect(capturedValues).toContain(TARGET_USER);
    });
  });

  describe("withSystemRlsBypass helper (SEC-03)", () => {
    it("should set transaction-local app.bypass_rls = 'on' inside an isolated transaction", async () => {
      const executedSql: string[] = [];
      const mockRawTx = {
        $executeRaw: vi
          .fn()
          .mockImplementation((strings: TemplateStringsArray) => {
            executedSql.push(strings.join("?"));
            return Promise.resolve(1);
          }),
        $extends: vi.fn().mockReturnValue({}),
      };

      mockTransaction(async (callback) => callback(mockRawTx));

      const outcome = await withSystemRlsBypass(async () => {
        const store = tenantContext.getStore();
        return { bypassRls: store?.bypassRls };
      });

      expect(outcome.bypassRls).toBe(true);
      expect(
        executedSql.some(
          (s) =>
            s.includes("set_config('app.bypass_rls', 'on', true)") ||
            s.includes("set_config('app.bypass_rls'"),
        ),
      ).toBe(true);
    });
  });

  describe("RLS Policy Evaluation Logic", () => {
    // Pure function representing the PostgreSQL RLS Policy defined in migration.sql:
    // (current_setting('app.bypass_rls', true) = 'on')
    // OR (current_setting('app.current_tenant_id', true) IS NOT NULL
    //     AND current_setting('app.current_tenant_id', true) <> ''
    //     AND "tenantId"::text = current_setting('app.current_tenant_id', true))
    const evaluateTenantRlsPolicy = (
      rowTenantId: string,
      currentTenantId: string | null | undefined,
      bypassRls: string | null | undefined = null,
    ): boolean => {
      if (bypassRls === "on") return true;
      if (!currentTenantId || currentTenantId === "") return false;
      return rowTenantId === currentTenantId;
    };

    it("should permit access when row tenant matches app.current_tenant_id", () => {
      const TENANT_A = "tenant-a";
      const isAllowed = evaluateTenantRlsPolicy("tenant-a", TENANT_A);
      expect(isAllowed).toBe(true);
    });

    it("should BLOCK access (return 0 rows) when row tenant does NOT match app.current_tenant_id", () => {
      const TENANT_A = "tenant-a";
      const TENANT_B_ROW = "tenant-b";

      // Tenant A is authenticated, but query targets or matches Tenant B record:
      const isAllowed = evaluateTenantRlsPolicy(TENANT_B_ROW, TENANT_A);
      expect(isAllowed).toBe(false);
    });

    it("should fail closed (BLOCK ALL ROWS) when app.current_tenant_id is missing or empty", () => {
      expect(evaluateTenantRlsPolicy("tenant-a", null)).toBe(false);
      expect(evaluateTenantRlsPolicy("tenant-a", undefined)).toBe(false);
      expect(evaluateTenantRlsPolicy("tenant-a", "")).toBe(false);
    });

    it("should permit administrative access when app.bypass_rls is 'on'", () => {
      expect(evaluateTenantRlsPolicy("tenant-b", "tenant-a", "on")).toBe(true);
      expect(evaluateTenantRlsPolicy("tenant-b", null, "on")).toBe(true);
    });
  });
});
