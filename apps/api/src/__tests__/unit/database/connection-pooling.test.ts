/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, afterEach } from "vitest";
import { dbConfig } from "@pillar/config";
import {
  basePrisma,
  buildPrismaClientOptions,
  isStatementTimeoutError,
  runInTransaction,
  tenantContext,
  withStatementTimeout,
} from "@pillar/database";

describe("[ARCH-03] Database Connection Pooling & PgBouncer Compatibility", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("builds PrismaClientOptions with datasourceUrl from dbConfig.url when present", () => {
    const pooledUrl =
      "postgresql://postgres:secret@pgbouncer:6432/pillar?schema=public&pgbouncer=true&connection_limit=15&pool_timeout=10";

    expect(
      buildPrismaClientOptions({
        datasourceUrl: pooledUrl,
        nodeEnv: "production",
      }),
    ).toEqual({
      datasourceUrl: pooledUrl,
      log: ["error"],
    });

    expect(
      buildPrismaClientOptions({
        datasourceUrl: undefined,
        nodeEnv: "development",
      }),
    ).toEqual({
      log: ["error", "warn"],
    });

    // Verify default argument delegates to dbConfig.url
    const defaultOptions = buildPrismaClientOptions();
    if (dbConfig.url) {
      expect(defaultOptions.datasourceUrl).toBe(dbConfig.url);
    } else {
      expect(defaultOptions.datasourceUrl).toBeUndefined();
    }
  });

  it("injects transaction-local set_config(..., true) in runInTransaction for PgBouncer transaction pool safety", async () => {
    const executeRawCalls: Array<{ sql: string; values: unknown[] }> = [];
    const mockRawTx = {
      $executeRaw: vi.fn(
        (strings: TemplateStringsArray, ...values: unknown[]) => {
          executeRawCalls.push({ sql: strings.join("?"), values });
          return Promise.resolve(1);
        },
      ),
    };

    const txSpy = vi
      .spyOn(basePrisma, "$transaction")
      .mockImplementation(async (fn: any) => fn(mockRawTx));

    await tenantContext.run(
      { tenantId: "tenant-pgbouncer-1", userId: "user-pgbouncer-1" },
      async () => {
        await runInTransaction(async () => "ok");
      },
    );

    expect(txSpy).toHaveBeenCalledTimes(1);
    expect(executeRawCalls.length).toBe(2);
    expect(executeRawCalls[0]?.sql).toContain(
      "set_config('app.current_tenant_id'",
    );
    expect(executeRawCalls[0]?.sql).toContain(", true)");
    expect(executeRawCalls[1]?.sql).toContain(
      "set_config('app.current_user_id'",
    );
    expect(executeRawCalls[1]?.sql).toContain(", true)");
  });

  it("enforces transaction-local statement_timeout via withStatementTimeout and detects SQLSTATE 57014 (ARCH-04)", async () => {
    const executeRawCalls: Array<{ sql: string; values: unknown[] }> = [];
    const mockRawTx = {
      $executeRaw: vi.fn(
        (strings: TemplateStringsArray, ...values: unknown[]) => {
          executeRawCalls.push({ sql: strings.join("?"), values });
          return Promise.resolve(1);
        },
      ),
    };

    const txSpy = vi
      .spyOn(basePrisma, "$transaction")
      .mockImplementation(async (fn: any) => fn(mockRawTx));

    const out = await tenantContext.run(
      { tenantId: "tenant-timeout-1" },
      async () => withStatementTimeout(12_000, async () => "completed"),
    );

    expect(out).toBe("completed");
    expect(txSpy).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({ timeout: 14_000 }),
    );
    expect(
      executeRawCalls.some(
        (c) =>
          c.sql.includes("set_config('statement_timeout'") &&
          c.sql.includes(", true)") &&
          c.values.includes("12000"),
      ),
    ).toBe(true);

    expect(isStatementTimeoutError({ code: "57014" })).toBe(true);
    expect(
      isStatementTimeoutError(
        new Error("canceling statement due to statement timeout"),
      ),
    ).toBe(true);
    expect(isStatementTimeoutError(new Error("unique violation"))).toBe(false);
  });
});
