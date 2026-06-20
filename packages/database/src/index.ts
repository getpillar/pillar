export { PrismaClient } from "@prisma/client";
export * from "@prisma/client";

import { PrismaClient, Prisma } from "@prisma/client";
import { AsyncLocalStorage } from "node:async_hooks";

export const tenantContext = new AsyncLocalStorage<{ tenantId?: string }>();

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const basePrisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = basePrisma;
}

// Generate the list of soft-deletable models from DMMF dynamically
const softDeletableModels = Prisma.dmmf.datamodel.models
  .filter((m) => m.fields.some((f) => f.name === "deletedAt"))
  .map((m) => m.name);

// Generate the list of tenant-isolated models
const tenantModels = Prisma.dmmf.datamodel.models
  .filter((m) => m.fields.some((f) => f.name === "tenantId"))
  .map((m) => m.name);

// Global Soft Delete & Tenant Isolation Middleware
basePrisma.$use(async (params, next) => {
  const store = tenantContext.getStore();
  const tenantId = store?.tenantId;

  // 1. Tenant Data Isolation Enforcement
  if (tenantId && params.model && tenantModels.includes(params.model)) {
    if (params.action === "create") {
      if (!params.args.data) params.args.data = {};
      params.args.data.tenantId = tenantId;
    }
    if (params.action === "createMany") {
      if (Array.isArray(params.args.data)) {
        params.args.data.forEach((d: any) => (d.tenantId = tenantId));
      } else if (params.args.data) {
        params.args.data.tenantId = tenantId;
      }
    }
    if (
      [
        "findMany",
        "findFirst",
        "count",
        "aggregate",
        "updateMany",
        "deleteMany",
        "update",
        "delete",
        "findUnique",
        "findUniqueOrThrow",
        "findFirstOrThrow",
      ].includes(params.action)
    ) {
      if (params.action === "findUnique" || params.action === "findUniqueOrThrow") {
        params.action = params.action === "findUnique" ? "findFirst" : "findFirstOrThrow";
      }
      if (!params.args) params.args = {};
      if (!params.args.where) params.args.where = {};
      params.args.where.tenantId = tenantId;
    }
  }

  // 2. Global Soft Delete Enforcement
  if (params.model && softDeletableModels.includes(params.model)) {
    if (params.action === "delete") {
      params.action = "update";
      params.args.data = { deletedAt: new Date() };
    }
    if (params.action === "deleteMany") {
      params.action = "updateMany";
      if (params.args.data !== undefined) {
        params.args.data.deletedAt = new Date();
      } else {
        params.args.data = { deletedAt: new Date() };
      }
    }
    if (["findMany", "findFirst", "count", "aggregate"].includes(params.action)) {
      if (!params.args) params.args = {};
      if (!params.args.where) params.args.where = {};
      if (params.args.where.deletedAt === undefined) {
        params.args.where.deletedAt = null;
      }
    }
    if (["findUnique", "findUniqueOrThrow"].includes(params.action)) {
      params.action = params.action === "findUnique" ? "findFirst" : "findFirstOrThrow";
      if (!params.args) params.args = {};
      if (!params.args.where) params.args.where = {};
      if (params.args.where.deletedAt === undefined) {
        params.args.where.deletedAt = null;
      }
    }
  }
  return next(params);
});

export const prisma = basePrisma;
