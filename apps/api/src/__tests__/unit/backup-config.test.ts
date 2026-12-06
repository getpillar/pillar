import { describe, it, expect } from "vitest";
import { envSchema, backupConfig } from "@pillar/config";

describe("PROD-013: Automated Database Backup & Disaster Recovery Config", () => {
  const VALID_BACKUP_KEY = "strong-aes-backup-encryption-key-for-dr-2026!";
  const SHORT_BACKUP_KEY = "short-key-123";
  const PLACEHOLDER_KEY = "backup-secret-key-123456";
  const REPEATING_KEY = "aaaaaaaaaaaaaaaa";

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

  describe("Environment Schema Validation", () => {
    it("should accept valid S3 backup configuration in production mode", () => {
      const result = envSchema.safeParse({
        ...BASE_PROD_ENV,
        BACKUP_S3_BUCKET: "pillar-backups-prod",
        BACKUP_AWS_ACCESS_KEY_ID: "AKIAIOSFODNN7EXAMPLE",
        BACKUP_AWS_SECRET_ACCESS_KEY:
          "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
        BACKUP_ENCRYPTION_KEY: VALID_BACKUP_KEY,
        BACKUP_SCHEDULE: "@daily",
        BACKUP_KEEP_DAYS: 14,
        AWS_REGION: "us-east-1",
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.BACKUP_S3_BUCKET).toBe("pillar-backups-prod");
        expect(result.data.BACKUP_AWS_ACCESS_KEY_ID).toBe(
          "AKIAIOSFODNN7EXAMPLE",
        );
        expect(result.data.BACKUP_ENCRYPTION_KEY).toBe(VALID_BACKUP_KEY);
        expect(result.data.BACKUP_KEEP_DAYS).toBe(14);
        expect(result.data.AWS_REGION).toBe("us-east-1");
      }
    });

    it("should reject BACKUP_S3_BUCKET when BACKUP_AWS_ACCESS_KEY_ID is missing", () => {
      const result = envSchema.safeParse({
        ...BASE_PROD_ENV,
        BACKUP_S3_BUCKET: "pillar-backups-prod",
        BACKUP_AWS_SECRET_ACCESS_KEY:
          "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
        BACKUP_ENCRYPTION_KEY: VALID_BACKUP_KEY,
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        const issues = result.error.issues;
        const keyIssue = issues.find((i) =>
          i.path.includes("BACKUP_AWS_ACCESS_KEY_ID"),
        );
        expect(keyIssue).toBeDefined();
        expect(keyIssue?.message).toContain(
          "BACKUP_AWS_ACCESS_KEY_ID is required",
        );
      }
    });

    it("should reject BACKUP_S3_BUCKET when BACKUP_AWS_SECRET_ACCESS_KEY is missing", () => {
      const result = envSchema.safeParse({
        ...BASE_PROD_ENV,
        BACKUP_S3_BUCKET: "pillar-backups-prod",
        BACKUP_AWS_ACCESS_KEY_ID: "AKIAIOSFODNN7EXAMPLE",
        BACKUP_ENCRYPTION_KEY: VALID_BACKUP_KEY,
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        const issues = result.error.issues;
        const keyIssue = issues.find((i) =>
          i.path.includes("BACKUP_AWS_SECRET_ACCESS_KEY"),
        );
        expect(keyIssue).toBeDefined();
        expect(keyIssue?.message).toContain(
          "BACKUP_AWS_SECRET_ACCESS_KEY is required",
        );
      }
    });

    it("should reject S3 archival in production when BACKUP_ENCRYPTION_KEY is missing", () => {
      const result = envSchema.safeParse({
        ...BASE_PROD_ENV,
        BACKUP_S3_BUCKET: "pillar-backups-prod",
        BACKUP_AWS_ACCESS_KEY_ID: "AKIAIOSFODNN7EXAMPLE",
        BACKUP_AWS_SECRET_ACCESS_KEY:
          "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        const issues = result.error.issues;
        const encIssue = issues.find((i) =>
          i.path.includes("BACKUP_ENCRYPTION_KEY"),
        );
        expect(encIssue).toBeDefined();
        expect(encIssue?.message).toContain(
          "BACKUP_ENCRYPTION_KEY is required",
        );
      }
    });

    it("should reject BACKUP_ENCRYPTION_KEY when shorter than 16 characters", () => {
      const result = envSchema.safeParse({
        ...BASE_PROD_ENV,
        BACKUP_S3_BUCKET: "pillar-backups-prod",
        BACKUP_AWS_ACCESS_KEY_ID: "AKIAIOSFODNN7EXAMPLE",
        BACKUP_AWS_SECRET_ACCESS_KEY:
          "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
        BACKUP_ENCRYPTION_KEY: SHORT_BACKUP_KEY,
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        const issues = result.error.issues;
        const encIssue = issues.find((i) =>
          i.path.includes("BACKUP_ENCRYPTION_KEY"),
        );
        expect(encIssue).toBeDefined();
        expect(encIssue?.message).toContain("must be at least 16 characters");
      }
    });

    it("should reject placeholder or repeating BACKUP_ENCRYPTION_KEY in production", () => {
      const placeholderResult = envSchema.safeParse({
        ...BASE_PROD_ENV,
        BACKUP_ENCRYPTION_KEY: PLACEHOLDER_KEY,
      });
      expect(placeholderResult.success).toBe(false);

      const repeatingResult = envSchema.safeParse({
        ...BASE_PROD_ENV,
        BACKUP_ENCRYPTION_KEY: REPEATING_KEY,
      });
      expect(repeatingResult.success).toBe(false);
    });

    it("should allow running without backup credentials in development mode", () => {
      const devResult = envSchema.safeParse({
        NODE_ENV: "development",
        JWT_SECRET: "dev-secret-key-12345",
      });

      expect(devResult.success).toBe(true);
      if (devResult.success) {
        expect(devResult.data.BACKUP_SCHEDULE).toBe("@daily");
        expect(devResult.data.BACKUP_KEEP_DAYS).toBe(14);
        expect(devResult.data.BACKUP_S3_BUCKET).toBeUndefined();
      }
    });
  });

  describe("backupConfig Object Structure", () => {
    it("should expose immutable backupConfig with proper shape", () => {
      expect(backupConfig).toBeDefined();
      expect(typeof backupConfig.schedule).toBe("string");
      expect(typeof backupConfig.keepDays).toBe("number");
      expect(typeof backupConfig.keepWeeks).toBe("number");
      expect(typeof backupConfig.keepMonths).toBe("number");
      expect(typeof backupConfig.region).toBe("string");
      expect(typeof backupConfig.drRegion).toBe("string");
      expect(typeof backupConfig.walSyncIntervalSeconds).toBe("number");
      expect(typeof backupConfig.walLocalRetentionMinutes).toBe("number");
      expect(typeof backupConfig.isConfigured).toBe("boolean");
      expect(Object.isFrozen(backupConfig)).toBe(true);
    });

    it("enforces bounded WAL sync interval (<= 300s) and cross-region DR bucket credentials (REL-01)", () => {
      const validWalConfig = envSchema.safeParse({
        ...BASE_PROD_ENV,
        BACKUP_S3_BUCKET: "pillar-backups-prod",
        BACKUP_DR_S3_BUCKET: "pillar-backups-dr",
        BACKUP_DR_AWS_REGION: "us-west-2",
        BACKUP_AWS_ACCESS_KEY_ID: "AKIAIOSFODNN7EXAMPLE",
        BACKUP_AWS_SECRET_ACCESS_KEY:
          "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
        BACKUP_ENCRYPTION_KEY: VALID_BACKUP_KEY,
        WAL_ARCHIVE_SYNC_INTERVAL_SECONDS: 60,
        WAL_LOCAL_RETENTION_MINUTES: 1440,
      });
      expect(validWalConfig.success).toBe(true);

      const exceedingRpo = envSchema.safeParse({
        ...BASE_PROD_ENV,
        WAL_ARCHIVE_SYNC_INTERVAL_SECONDS: 600,
      });
      expect(exceedingRpo.success).toBe(false);

      const drBucketMissingCreds = envSchema.safeParse({
        ...BASE_PROD_ENV,
        BACKUP_DR_S3_BUCKET: "pillar-backups-dr",
      });
      expect(drBucketMissingCreds.success).toBe(false);
    });
  });
});
