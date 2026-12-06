/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { envSchema, storageConfig } from "@pillar/config";

vi.mock("@pillar/database", () => ({
  prisma: {
    lienWaiver: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    vendor: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    project: {
      findFirst: vi.fn(),
    },
    ownerWeeklyReport: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

import { prisma } from "@pillar/database";
import * as LienWaiverService from "@/modules/finance/services/lien-waiver.service.js";
import * as OwnerReportService from "@/modules/reports/services/owner-report.service.js";

describe("REL-02: Durable Production Object Storage & Long-Lived PDF Document Resolution", () => {
  const rootDir = path.resolve(__dirname, "../../../../..");
  const composeProdPath = path.join(rootDir, "docker-compose.prod.yml");

  const BASE_PROD_ENV = {
    NODE_ENV: "production",
    JWT_SECRET: "super-secure-production-jwt-secret-key-12345",
    COOKIE_SECRET: "distinct-cookie-secret-for-production-min-32-chars",
    DATABASE_URL: "postgresql://user:pass@localhost:5432/pillar_prod",
    REDIS_URL: "redis://localhost:6379",
    ENCRYPTION_KEY:
      "2fd1f1027d66eb81875521ded6a7d4334441d59e2d0108e32285941466282f34",
    S3_BUCKET: "pillar-prod-storage",
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("Environment Config Fail-Fast Validation", () => {
    it("exposes immutable storageConfig", () => {
      expect(storageConfig).toBeDefined();
      expect(Object.isFrozen(storageConfig)).toBe(true);
    });

    it("rejects STORAGE_DRIVER=local in production and staging", () => {
      for (const envName of ["production", "staging"] as const) {
        const result = envSchema.safeParse({
          ...BASE_PROD_ENV,
          NODE_ENV: envName,
          STORAGE_DRIVER: "local",
        });

        expect(result.success).toBe(false);
        if (!result.success) {
          expect(
            result.error.issues.some((i) => i.path.includes("STORAGE_DRIVER")),
          ).toBe(true);
        }
      }
    });

    it("rejects production config missing S3_BUCKET / AWS_S3_BUCKET", () => {
      const { S3_BUCKET: _omitted, ...missingBucketEnv } = BASE_PROD_ENV;
      const result = envSchema.safeParse(missingBucketEnv);

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(
          result.error.issues.some((i) => i.path.includes("S3_BUCKET")),
        ).toBe(true);
      }
    });

    it("rejects partial static S3 credentials and accepts IAM-role S3 config in production", () => {
      const partialCreds = envSchema.safeParse({
        ...BASE_PROD_ENV,
        STORAGE_DRIVER: "s3",
        S3_ACCESS_KEY_ID: "AKIAEXAMPLE",
      });
      expect(partialCreds.success).toBe(false);

      const iamRoleProd = envSchema.safeParse({
        ...BASE_PROD_ENV,
        STORAGE_DRIVER: "s3",
      });
      expect(iamRoleProd.success).toBe(true);
    });
  });

  describe("Production Docker Compose Storage Injection", () => {
    it("configures STORAGE_DRIVER=s3 and required S3_BUCKET on api, worker, and ai services", () => {
      const prodContent = fs.readFileSync(composeProdPath, "utf-8");

      const apiBlock = prodContent.slice(
        prodContent.indexOf("container_name: pillar-api-prod"),
        prodContent.indexOf("container_name: pillar-worker-prod"),
      );
      const workerBlock = prodContent.slice(
        prodContent.indexOf("container_name: pillar-worker-prod"),
        prodContent.indexOf("container_name: pillar-web-prod"),
      );
      const aiBlock = prodContent.slice(
        prodContent.indexOf("container_name: pillar-ai-prod"),
        prodContent.indexOf("container_name: pillar-caddy-prod"),
      );

      for (const block of [apiBlock, workerBlock, aiBlock]) {
        expect(block).toMatch(/STORAGE_DRIVER:\s*\$\{STORAGE_DRIVER:-s3\}/);
        expect(block).toMatch(/S3_BUCKET:\s*\$\{S3_BUCKET:\?/);
      }

      for (const block of [apiBlock, workerBlock]) {
        expect(block).toMatch(/S3_SSE_MODE:/);
        expect(block).toMatch(/STORAGE_SIGNING_SECRET:/);
      }
    });
  });

  describe("Read-Time Fresh Signed URL Minting Across Time Jumps", () => {
    it("mints non-expired download URLs for LienWaiver and OwnerWeeklyReport even hours after persistence", async () => {
      const nowSpy = vi.spyOn(Date, "now");
      const t0 = 1_800_000_000_000;
      const twoHoursLater = t0 + 2 * 3600 * 1000;

      const waiverKey =
        "tenant-1/proj-1/lien-waivers/lien-waiver-lw-pitr-1.pdf";
      const reportKey =
        "tenant-1/proj-1/owner-reports/owner-report-rep-pitr-1.pdf";

      vi.mocked(prisma.lienWaiver.findFirst).mockResolvedValue({
        id: "lw-pitr-1",
        tenantId: "tenant-1",
        projectId: "proj-1",
        vendorId: null,
        type: "CONDITIONAL",
        status: "PENDING_SIGNATURE",
        amount: 12500,
        documentUrl: waiverKey,
        createdAt: new Date(t0),
        updatedAt: new Date(t0),
        deletedAt: null,
        project: { id: "proj-1", name: "Riverfront Tower" },
      } as any);

      vi.mocked(prisma.ownerWeeklyReport.findFirst).mockResolvedValue({
        id: "rep-pitr-1",
        tenantId: "tenant-1",
        projectId: "proj-1",
        status: "COMPLETED",
        documentUrl: reportKey,
        startDate: new Date(t0),
        endDate: new Date(t0),
        createdAt: new Date(t0),
        updatedAt: new Date(t0),
        deletedAt: null,
      } as any);

      nowSpy.mockReturnValue(t0);
      const waiverReadT0 = await LienWaiverService.getLienWaiverById(
        "lw-pitr-1",
        "tenant-1",
      );
      const reportReadT0 = await OwnerReportService.getOwnerReportById(
        "tenant-1",
        "proj-1",
        "rep-pitr-1",
      );

      // Simulate reading the same records 2 hours later (well past 1h presigned expiry)
      nowSpy.mockReturnValue(twoHoursLater);
      const waiverReadT2h = await LienWaiverService.getLienWaiverById(
        "lw-pitr-1",
        "tenant-1",
      );
      const reportReadT2h = await OwnerReportService.getOwnerReportById(
        "tenant-1",
        "proj-1",
        "rep-pitr-1",
      );

      if (
        "data" in waiverReadT0 &&
        waiverReadT0.data &&
        "data" in waiverReadT2h &&
        waiverReadT2h.data
      ) {
        const urlT0 = new URL(
          waiverReadT0.data.documentUrl!,
          "http://localhost:4000",
        );
        const urlT2h = new URL(
          waiverReadT2h.data.documentUrl!,
          "http://localhost:4000",
        );
        const expT0 = Number(urlT0.searchParams.get("expires"));
        const expT2h = Number(urlT2h.searchParams.get("expires"));
        expect(expT2h).toBeGreaterThan(expT0);
        expect(expT2h).toBeGreaterThan(Math.floor(twoHoursLater / 1000));
        expect(waiverReadT2h.data.documentUrl).toContain(waiverKey);
      } else {
        throw new Error("Expected lien waiver data on reads");
      }

      if (
        "data" in reportReadT0 &&
        reportReadT0.data &&
        "data" in reportReadT2h &&
        reportReadT2h.data
      ) {
        const urlT0 = new URL(
          reportReadT0.data.documentUrl!,
          "http://localhost:4000",
        );
        const urlT2h = new URL(
          reportReadT2h.data.documentUrl!,
          "http://localhost:4000",
        );
        const expT0 = Number(urlT0.searchParams.get("expires"));
        const expT2h = Number(urlT2h.searchParams.get("expires"));
        expect(expT2h).toBeGreaterThan(expT0);
        expect(expT2h).toBeGreaterThan(Math.floor(twoHoursLater / 1000));
        expect(reportReadT2h.data.documentUrl).toContain(reportKey);
      } else {
        throw new Error("Expected owner report data on reads");
      }
    });
  });
});
