import { describe, it, expect, beforeAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  getTestContext,
  TestContext,
  injectAuthenticated,
} from "@/__tests__/helpers/test-helpers.js";
import { prisma } from "@pillar/database";

describe("Financial Ledger API Integration Suite", () => {
  let ctx: TestContext;
  let app: FastifyInstance;
  let token: string;
  let projectId: string;
  let tenantId: string;

  beforeAll(async () => {
    ctx = await getTestContext();
    app = ctx.app;
    token = ctx.token;
    projectId = ctx.projectId;
    tenantId = ctx.tenantId;

    // Clean up existing ledger records for clean test state
    await prisma.financialLedgerRecord.deleteMany({
      where: { tenantId, projectId },
    });
  });

  describe("Ledger Management (/projects/:projectId/ledger)", () => {
    let creditRecordId: string;
    let debitRecordId: string;

    it("GET /api/v1/projects/:projectId/ledger should return empty initial ledger", async () => {
      const response = await injectAuthenticated(app, token, {
        method: "GET",
        url: `/api/v1/projects/${projectId}/ledger`,
      });

      expect(response.statusCode).toBe(200);
      const { data } = response.json();
      expect(data.records).toEqual([]);
      expect(data.totalCount).toBe(0);
      expect(data.balance).toBe(0);
      expect(data.totalCredits).toBe(0);
      expect(data.totalDebits).toBe(0);
    });

    it("POST /api/v1/projects/:projectId/ledger should record a CREDIT entry", async () => {
      const response = await injectAuthenticated(app, token, {
        method: "POST",
        url: `/api/v1/projects/${projectId}/ledger`,
        payload: {
          amount: 10000.0,
          currency: "USD",
          entryType: "CREDIT",
          sourceCategory: "MANUAL_ADJUSTMENT",
          sourceId: "ADJ-INITIAL-BUDGET",
          description: "Initial Project Budget Allocation",
        },
      });

      expect(response.statusCode).toBe(201);
      const { data } = response.json();
      expect(data.id).toBeDefined();
      expect(data.projectId).toBe(projectId);
      expect(data.tenantId).toBe(tenantId);
      expect(Number(data.amount)).toBe(10000.0);
      expect(data.entryType).toBe("CREDIT");
      expect(data.description).toBe("Initial Project Budget Allocation");
      creditRecordId = data.id;
    });

    it("POST /api/v1/projects/:projectId/ledger should record a DEBIT entry", async () => {
      const response = await injectAuthenticated(app, token, {
        method: "POST",
        url: `/api/v1/projects/${projectId}/ledger`,
        payload: {
          amount: 3500.5,
          currency: "USD",
          entryType: "DEBIT",
          sourceCategory: "EXPENSE",
          sourceId: "EXP-CONCRETE-001",
          description: "Ready-mix concrete delivery for foundation",
        },
      });

      expect(response.statusCode).toBe(201);
      const { data } = response.json();
      expect(data.id).toBeDefined();
      expect(Number(data.amount)).toBe(3500.5);
      expect(data.entryType).toBe("DEBIT");
      expect(data.sourceCategory).toBe("EXPENSE");
      debitRecordId = data.id;
    });

    it("GET /api/v1/projects/:projectId/ledger should calculate totals and net running balance", async () => {
      const response = await injectAuthenticated(app, token, {
        method: "GET",
        url: `/api/v1/projects/${projectId}/ledger`,
      });

      expect(response.statusCode).toBe(200);
      const { data } = response.json();
      expect(data.records).toHaveLength(2);
      expect(data.totalCount).toBe(2);
      expect(data.totalCredits).toBe(10000.0);
      expect(data.totalDebits).toBe(3500.5);
      expect(data.balance).toBe(6499.5);
    });

    it("GET /api/v1/projects/:projectId/ledger?entryType=CREDIT should filter by entry type", async () => {
      const response = await injectAuthenticated(app, token, {
        method: "GET",
        url: `/api/v1/projects/${projectId}/ledger?entryType=CREDIT`,
      });

      expect(response.statusCode).toBe(200);
      const { data } = response.json();
      expect(data.records).toHaveLength(1);
      expect(data.records[0].id).toBe(creditRecordId);
      expect(data.records[0].entryType).toBe("CREDIT");
    });

    it("GET /api/v1/projects/:projectId/ledger?search=concrete should search description and source ID", async () => {
      const response = await injectAuthenticated(app, token, {
        method: "GET",
        url: `/api/v1/projects/${projectId}/ledger?search=concrete`,
      });

      expect(response.statusCode).toBe(200);
      const { data } = response.json();
      expect(data.records).toHaveLength(1);
      expect(data.records[0].id).toBe(debitRecordId);
    });

    it("GET /api/v1/projects/:projectId/ledger/export/csv should stream a downloadable CSV file", async () => {
      const response = await injectAuthenticated(app, token, {
        method: "GET",
        url: `/api/v1/projects/${projectId}/ledger/export/csv`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toContain("text/csv");
      expect(response.headers["content-disposition"]).toContain(".csv");
      expect(response.body).toContain(
        "Timestamp,Entry Type,Category,Source ID,Description,Amount,Currency,Recorded By",
      );
      expect(response.body).toContain("Initial Project Budget Allocation");
      expect(response.body).toContain(
        "Ready-mix concrete delivery for foundation",
      );
    });

    it("POST /api/v1/projects/:projectId/ledger should reject invalid payload", async () => {
      const response = await injectAuthenticated(app, token, {
        method: "POST",
        url: `/api/v1/projects/${projectId}/ledger`,
        payload: {
          amount: -50, // Invalid negative amount
          entryType: "INVALID_TYPE",
          description: "",
        },
      });

      expect(response.statusCode).toBe(400);
    });
  });
});
