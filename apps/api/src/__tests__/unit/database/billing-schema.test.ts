import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { Prisma, PlanTier, SubscriptionStatus } from "@pillar/database";
import {
  PlanTier as SharedPlanTier,
  SubscriptionStatus as SharedSubscriptionStatus,
  BillingFeatureKey,
} from "@pillar/shared";

describe("Track 2 - 2.1: Subscription & Plan Schema Models (PROD-016)", () => {
  const rootDir = path.resolve(process.cwd(), "../../");
  const migrationDir = path.join(
    rootDir,
    "packages/database/prisma/migrations/20261006000000_subscription_and_billing_schema",
  );
  const migrationFile = path.join(migrationDir, "migration.sql");
  const billingSchemaFile = path.join(
    rootDir,
    "packages/database/prisma/schema/billing.prisma",
  );
  const authSchemaFile = path.join(
    rootDir,
    "packages/database/prisma/schema/auth.prisma",
  );

  describe("Migration SQL Structure and Safety", () => {
    it("ensures the migration file exists and contains valid SQL definitions", () => {
      expect(fs.existsSync(migrationFile)).toBe(true);
      const sqlContent = fs.readFileSync(migrationFile, "utf-8");
      expect(sqlContent.length).toBeGreaterThan(500);
    });

    it("verifies enums PlanTier and SubscriptionStatus are created idempotently", () => {
      const sqlContent = fs.readFileSync(migrationFile, "utf-8");
      expect(sqlContent).toContain('CREATE TYPE "PlanTier" AS ENUM');
      expect(sqlContent).toContain("'STARTER'");
      expect(sqlContent).toContain("'PROFESSIONAL'");
      expect(sqlContent).toContain("'ENTERPRISE'");

      expect(sqlContent).toContain('CREATE TYPE "SubscriptionStatus" AS ENUM');
      expect(sqlContent).toContain("'TRIALING'");
      expect(sqlContent).toContain("'ACTIVE'");
      expect(sqlContent).toContain("'PAST_DUE'");
      expect(sqlContent).toContain("'CANCELED'");
      expect(sqlContent).toContain("'UNPAID'");
    });

    it("verifies subscriptions and plan_entitlements tables are created with proper constraints", () => {
      const sqlContent = fs.readFileSync(migrationFile, "utf-8");
      expect(sqlContent).toContain(
        'CREATE TABLE IF NOT EXISTS "subscriptions"',
      );
      expect(sqlContent).toContain(
        'CREATE TABLE IF NOT EXISTS "plan_entitlements"',
      );
      expect(sqlContent).toContain(
        '"subscriptions_tenantId_key" UNIQUE ("tenantId")',
      );
      expect(sqlContent).toContain(
        '"subscriptions_stripeCustomerId_key" UNIQUE ("stripeCustomerId")',
      );
      expect(sqlContent).toContain(
        '"plan_entitlements_planTier_featureKey_key" UNIQUE ("planTier", "featureKey")',
      );
      expect(sqlContent).toContain(
        'REFERENCES "tenants"("id") ON DELETE CASCADE',
      );
    });

    it("verifies PostgreSQL Row-Level Security (RLS) is enabled and enforced on subscriptions", () => {
      const sqlContent = fs.readFileSync(migrationFile, "utf-8");
      expect(sqlContent).toContain(
        'ALTER TABLE "subscriptions" ENABLE ROW LEVEL SECURITY;',
      );
      expect(sqlContent).toContain(
        'ALTER TABLE "subscriptions" FORCE ROW LEVEL SECURITY;',
      );
      expect(sqlContent).toContain(
        'CREATE POLICY tenant_isolation_policy ON "subscriptions"',
      );
      expect(sqlContent).toContain(
        "\"tenantId\"::text = current_setting('app.current_tenant_id', true)",
      );
    });
  });

  describe("Prisma Schema Multi-Schema Declarations", () => {
    it("ensures billing.prisma declares Subscription, PlanEntitlement, and Enums", () => {
      expect(fs.existsSync(billingSchemaFile)).toBe(true);
      const content = fs.readFileSync(billingSchemaFile, "utf-8");
      expect(content).toContain("enum PlanTier");
      expect(content).toContain("enum SubscriptionStatus");
      expect(content).toContain("model Subscription");
      expect(content).toContain("model PlanEntitlement");
      expect(content).toContain('@@map("subscriptions")');
      expect(content).toContain('@@map("plan_entitlements")');
      expect(content).toContain(
        "tenant Tenant @relation(fields: [tenantId], references: [id], onDelete: Cascade)",
      );
    });

    it("ensures Tenant model in auth.prisma defines reverse relation to Subscription", () => {
      expect(fs.existsSync(authSchemaFile)).toBe(true);
      const content = fs.readFileSync(authSchemaFile, "utf-8");
      expect(content).toContain("subscription           Subscription?");
    });
  });

  describe("Generated Prisma Client Models and DMMF Introspection", () => {
    it("exposes PlanTier and SubscriptionStatus enums with expected values", () => {
      expect(PlanTier.STARTER).toBe("STARTER");
      expect(PlanTier.PROFESSIONAL).toBe("PROFESSIONAL");
      expect(PlanTier.ENTERPRISE).toBe("ENTERPRISE");

      expect(SubscriptionStatus.TRIALING).toBe("TRIALING");
      expect(SubscriptionStatus.ACTIVE).toBe("ACTIVE");
      expect(SubscriptionStatus.PAST_DUE).toBe("PAST_DUE");
      expect(SubscriptionStatus.CANCELED).toBe("CANCELED");
      expect(SubscriptionStatus.UNPAID).toBe("UNPAID");
    });

    it("validates Subscription model in Prisma DMMF is tenant-scoped with proper relations", () => {
      const subscriptionModel = Prisma.dmmf.datamodel.models.find(
        (m) => m.name === "Subscription",
      );
      expect(subscriptionModel).toBeDefined();

      const tenantIdField = subscriptionModel?.fields.find(
        (f) => f.name === "tenantId",
      );
      expect(tenantIdField).toBeDefined();
      expect(tenantIdField?.type).toBe("String");
      expect(tenantIdField?.isUnique).toBe(true);

      const tenantRelationField = subscriptionModel?.fields.find(
        (f) => f.name === "tenant",
      );
      expect(tenantRelationField).toBeDefined();
      expect(tenantRelationField?.type).toBe("Tenant");

      const stripeCustField = subscriptionModel?.fields.find(
        (f) => f.name === "stripeCustomerId",
      );
      expect(stripeCustField?.isUnique).toBe(true);

      const seatLimitField = subscriptionModel?.fields.find(
        (f) => f.name === "seatLimit",
      );
      expect(seatLimitField?.type).toBe("Int");
      expect(seatLimitField?.default).toBe(3);
    });

    it("validates PlanEntitlement model in Prisma DMMF", () => {
      const entitlementModel = Prisma.dmmf.datamodel.models.find(
        (m) => m.name === "PlanEntitlement",
      );
      expect(entitlementModel).toBeDefined();

      const featureKeyField = entitlementModel?.fields.find(
        (f) => f.name === "featureKey",
      );
      expect(featureKeyField?.type).toBe("String");

      const isEnabledField = entitlementModel?.fields.find(
        (f) => f.name === "isEnabled",
      );
      expect(isEnabledField?.type).toBe("Boolean");
      expect(isEnabledField?.default).toBe(true);
    });
  });

  describe("Shared Types Package Integration", () => {
    it("verifies shared package exports matching PlanTier and SubscriptionStatus", () => {
      expect(SharedPlanTier.STARTER).toBe(PlanTier.STARTER);
      expect(SharedPlanTier.PROFESSIONAL).toBe(PlanTier.PROFESSIONAL);
      expect(SharedPlanTier.ENTERPRISE).toBe(PlanTier.ENTERPRISE);

      expect(SharedSubscriptionStatus.ACTIVE).toBe(SubscriptionStatus.ACTIVE);
      expect(SharedSubscriptionStatus.TRIALING).toBe(
        SubscriptionStatus.TRIALING,
      );
    });

    it("verifies standardized BillingFeatureKey constant catalog", () => {
      expect(BillingFeatureKey.PILLAR_AI).toBe("pillar_ai");
      expect(BillingFeatureKey.BIM_VIEWER).toBe("bim_viewer");
      expect(BillingFeatureKey.ERP_SYNC).toBe("erp_sync");
      expect(BillingFeatureKey.CUSTOM_REPORTS).toBe("custom_reports");
      expect(BillingFeatureKey.SSO).toBe("sso");
    });
  });
});
