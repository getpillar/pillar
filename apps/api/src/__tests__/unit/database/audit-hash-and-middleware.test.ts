import { describe, it, expect, vi, beforeEach } from "vitest";
import { EventEmitter } from "node:events";
import {
  GENESIS_AUDIT_HASH,
  appendTamperEvidentAuditLog,
  auditMiddleware,
  computeAuditEntryHash,
  verifyAuditHashChain,
  type MiddlewareContext,
  type PrismaMiddlewareParams,
} from "@pillar/database";

describe("Tamper-Evident Audit Hash Chain & Middleware (SEC-09)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("computeAuditEntryHash & verifyAuditHashChain", () => {
    it("verifies a multi-entry hash chain and tolerates JSONB key reordering", async () => {
      const tenantId = "tenant-audit-1";
      const createdRows: Array<Record<string, unknown>> = [];

      const mockTx = {
        $executeRaw: vi.fn().mockResolvedValue(1),
        systemAuditLog: {
          findFirst: vi.fn(async () => {
            const last = createdRows[createdRows.length - 1];
            return last ? { entryHash: last.entryHash as string } : null;
          }),
          create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
            createdRows.push(data);
            return data;
          }),
        },
      };

      const first = await appendTamperEvidentAuditLog(mockTx, {
        tenantId,
        userId: "user-1",
        action: "create",
        model: "Expense",
        recordId: "exp-1",
        oldData: null,
        newData: { b: 2, a: 1, nested: { z: true, y: "ok" } },
      });

      const second = await appendTamperEvidentAuditLog(mockTx, {
        tenantId,
        userId: "user-1",
        action: "update",
        model: "Expense",
        recordId: "exp-1",
        oldData: { a: 1, b: 2 },
        newData: { a: 1, b: 99 },
      });

      expect(mockTx.$executeRaw).toHaveBeenCalledTimes(2);
      expect(first.prevHash).toBe(GENESIS_AUDIT_HASH);
      expect(second.prevHash).toBe(first.entryHash);
      expect(first.entryHash).toMatch(/^[a-f0-9]{64}$/);
      expect(second.entryHash).toMatch(/^[a-f0-9]{64}$/);

      // Simulate PostgreSQL JSONB reordering keys on read
      const reorderedRows = createdRows.map((row, idx) => ({
        id: row.id as string,
        tenantId: row.tenantId as string,
        userId: (row.userId as string | null) ?? null,
        action: row.action as string,
        model: row.model as string,
        recordId: row.recordId as string,
        oldData: row.oldData ?? null,
        newData:
          idx === 0
            ? { nested: { y: "ok", z: true }, a: 1, b: 2 }
            : { b: 99, a: 1 },
        prevHash: row.prevHash as string,
        entryHash: row.entryHash as string,
        createdAt: row.createdAt as Date,
      }));

      const report = verifyAuditHashChain(tenantId, reorderedRows);
      expect(report).toEqual({
        tenantId,
        valid: true,
        checkedCount: 2,
        hashedCount: 2,
        unhashedLegacyCount: 0,
      });
    });

    it("detects payload tampering, broken prevHash links, and post-chain unhashed rows", () => {
      const tenantId = "tenant-tamper";
      const t1 = new Date("2026-12-06T10:00:00.000Z");
      const t2 = new Date("2026-12-06T10:01:00.000Z");

      const h1 = computeAuditEntryHash({
        id: "log-1",
        tenantId,
        userId: "u-1",
        action: "create",
        model: "PaymentApplication",
        recordId: "pa-1",
        oldData: null,
        newData: { amount: 1000 },
        prevHash: GENESIS_AUDIT_HASH,
        createdAt: t1,
      });

      const h2 = computeAuditEntryHash({
        id: "log-2",
        tenantId,
        userId: "u-1",
        action: "update",
        model: "PaymentApplication",
        recordId: "pa-1",
        oldData: { amount: 1000 },
        newData: { amount: 2000 },
        prevHash: h1,
        createdAt: t2,
      });

      const validChain = [
        {
          id: "log-1",
          tenantId,
          userId: "u-1",
          action: "create",
          model: "PaymentApplication",
          recordId: "pa-1",
          oldData: null,
          newData: { amount: 1000 },
          prevHash: GENESIS_AUDIT_HASH,
          entryHash: h1,
          createdAt: t1,
        },
        {
          id: "log-2",
          tenantId,
          userId: "u-1",
          action: "update",
          model: "PaymentApplication",
          recordId: "pa-1",
          oldData: { amount: 1000 },
          newData: { amount: 2000 },
          prevHash: h1,
          entryHash: h2,
          createdAt: t2,
        },
      ];

      // 1. Tamper with amount in log-2
      const tamperedPayload = [
        validChain[0]!,
        { ...validChain[1]!, newData: { amount: 999999 } },
      ];
      const payloadReport = verifyAuditHashChain(tenantId, tamperedPayload);
      expect(payloadReport.valid).toBe(false);
      expect(payloadReport.brokenAtLogId).toBe("log-2");

      // 2. Tamper with prevHash link
      const brokenLink = [
        validChain[0]!,
        { ...validChain[1]!, prevHash: "f".repeat(64) },
      ];
      const linkReport = verifyAuditHashChain(tenantId, brokenLink);
      expect(linkReport.valid).toBe(false);
      expect(linkReport.brokenAtLogId).toBe("log-2");

      // 3. Unhashed row inserted after hashed chain started
      const gapChain = [
        validChain[0]!,
        {
          id: "log-unhashed",
          tenantId,
          userId: null,
          action: "delete",
          model: "Expense",
          recordId: "exp-1",
          oldData: null,
          newData: null,
          prevHash: null,
          entryHash: null,
          createdAt: t2,
        },
      ];
      const gapReport = verifyAuditHashChain(tenantId, gapChain);
      expect(gapReport.valid).toBe(false);
      expect(gapReport.brokenAtLogId).toBe("log-unhashed");
    });

    it("tolerates leading legacy unhashed rows prior to hashed chain start", () => {
      const tenantId = "tenant-legacy";
      const t1 = new Date("2026-01-01T00:00:00.000Z");
      const t2 = new Date("2026-12-06T10:00:00.000Z");
      const h2 = computeAuditEntryHash({
        id: "log-2",
        tenantId,
        userId: "u-1",
        action: "create",
        model: "Project",
        recordId: "p-1",
        oldData: null,
        newData: { name: "Tower A" },
        prevHash: GENESIS_AUDIT_HASH,
        createdAt: t2,
      });

      const report = verifyAuditHashChain(tenantId, [
        {
          id: "legacy-1",
          tenantId,
          userId: null,
          action: "create",
          model: "Project",
          recordId: "p-0",
          oldData: null,
          newData: { name: "Old" },
          prevHash: null,
          entryHash: null,
          createdAt: t1,
        },
        {
          id: "log-2",
          tenantId,
          userId: "u-1",
          action: "create",
          model: "Project",
          recordId: "p-1",
          oldData: null,
          newData: { name: "Tower A" },
          prevHash: GENESIS_AUDIT_HASH,
          entryHash: h2,
          createdAt: t2,
        },
      ]);

      expect(report).toEqual({
        tenantId,
        valid: true,
        checkedCount: 2,
        hashedCount: 1,
        unhashedLegacyCount: 1,
      });
    });
  });

  describe("auditMiddleware synchronous persistence & bulk expansion", () => {
    it("automatically captures oldData on regulated models and persists synchronously in tx", async () => {
      const emitter = new EventEmitter();
      const auditEvents: Array<Record<string, unknown>> = [];
      emitter.on("audit:log", (p) => auditEvents.push(p));

      const findFirstMock = vi.fn().mockResolvedValue({
        id: "exp-10",
        amount: "120.00",
        status: "pending",
      });
      const createdAuditLogs: Array<Record<string, unknown>> = [];

      const mockTx = {
        $executeRaw: vi.fn().mockResolvedValue(1),
        expense: {
          findFirst: findFirstMock,
        },
        systemAuditLog: {
          findFirst: vi.fn().mockResolvedValue(null),
          create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
            createdAuditLogs.push(data);
            return data;
          }),
        },
      };

      const params: PrismaMiddlewareParams = {
        model: "Expense",
        operation: "update",
        args: { where: { id: "exp-10" }, data: { status: "approved" } },
        query: vi.fn(),
        context: {
          tenantId: "tenant-1",
          userId: "user-1",
          tx: mockTx as unknown as MiddlewareContext["tx"],
          basePrisma: mockTx as unknown as MiddlewareContext["basePrisma"],
          tenantModels: ["Expense"],
          softDeletableModels: ["Expense"],
          dbEventEmitter: emitter,
          captureOldData: false, // Regulated model must still capture oldData!
          dbLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
        },
        opToRun: "update",
        operationWasRewritten: false,
      };

      await auditMiddleware(params, async () => ({
        id: "exp-10",
        amount: "120.00",
        status: "approved",
      }));

      expect(findFirstMock).toHaveBeenCalledTimes(1);
      expect(createdAuditLogs).toHaveLength(1);
      expect(createdAuditLogs[0]).toMatchObject({
        tenantId: "tenant-1",
        userId: "user-1",
        action: "update",
        model: "Expense",
        recordId: "exp-10",
        oldData: { id: "exp-10", amount: "120.00", status: "pending" },
        newData: { id: "exp-10", amount: "120.00", status: "approved" },
        prevHash: GENESIS_AUDIT_HASH,
      });
      expect(createdAuditLogs[0]?.entryHash).toMatch(/^[a-f0-9]{64}$/);
      expect(auditEvents).toHaveLength(1);
      expect(auditEvents[0]?.persistedSync).toBe(true);
    });

    it("expands updateMany on regulated models into per-record audit logs with real recordIds", async () => {
      const emitter = new EventEmitter();
      const createdAuditLogs: Array<Record<string, unknown>> = [];

      const mockTx = {
        $executeRaw: vi.fn().mockResolvedValue(1),
        expense: {
          findFirst: vi.fn(),
          findMany: vi.fn().mockResolvedValue([
            { id: "exp-1", status: "draft", amount: "50.00" },
            { id: "exp-2", status: "draft", amount: "75.00" },
          ]),
        },
        systemAuditLog: {
          findFirst: vi.fn(async () => {
            const last = createdAuditLogs[createdAuditLogs.length - 1];
            return last ? { entryHash: last.entryHash as string } : null;
          }),
          create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
            createdAuditLogs.push(data);
            return data;
          }),
        },
      };

      const params: PrismaMiddlewareParams = {
        model: "Expense",
        operation: "updateMany",
        args: { where: { status: "draft" }, data: { status: "submitted" } },
        query: vi.fn(),
        context: {
          tenantId: "tenant-1",
          userId: "user-9",
          tx: mockTx as unknown as MiddlewareContext["tx"],
          basePrisma: mockTx as unknown as MiddlewareContext["basePrisma"],
          tenantModels: ["Expense"],
          softDeletableModels: ["Expense"],
          dbEventEmitter: emitter,
          captureOldData: true,
          dbLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
        },
        opToRun: "updateMany",
        operationWasRewritten: false,
      };

      await auditMiddleware(params, async () => ({ count: 2 }));

      expect(createdAuditLogs).toHaveLength(2);
      expect(createdAuditLogs[0]?.recordId).toBe("exp-1");
      expect(createdAuditLogs[0]?.oldData).toEqual({
        id: "exp-1",
        status: "draft",
        amount: "50.00",
      });
      expect(createdAuditLogs[0]?.newData).toEqual({
        id: "exp-1",
        status: "submitted",
        amount: "50.00",
      });
      expect(createdAuditLogs[1]?.recordId).toBe("exp-2");
      expect(createdAuditLogs[1]?.prevHash).toBe(
        createdAuditLogs[0]?.entryHash,
      );
    });
  });
});
