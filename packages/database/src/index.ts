export { PrismaClient } from "@prisma/client";
export * from "@prisma/client";

import { PrismaClient, Prisma } from "@prisma/client";
import { AsyncLocalStorage } from "node:async_hooks";

export const tenantContext = new AsyncLocalStorage<{
  tenantId?: string;
  userId?: string;
}>();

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
      if (
        params.action === "findUnique" ||
        params.action === "findUniqueOrThrow"
      ) {
        params.action =
          params.action === "findUnique" ? "findFirst" : "findFirstOrThrow";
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
    if (
      ["findMany", "findFirst", "count", "aggregate"].includes(params.action)
    ) {
      if (!params.args) params.args = {};
      if (!params.args.where) params.args.where = {};
      if (params.args.where.deletedAt === undefined) {
        params.args.where.deletedAt = null;
      }
    }
    if (["findUnique", "findUniqueOrThrow"].includes(params.action)) {
      params.action =
        params.action === "findUnique" ? "findFirst" : "findFirstOrThrow";
      if (!params.args) params.args = {};
      if (!params.args.where) params.args.where = {};
      if (params.args.where.deletedAt === undefined) {
        params.args.where.deletedAt = null;
      }
    }
  }

  // Universal Audit Logging
  let oldData: any = null;
  const isMutation = ["create", "update", "delete"].includes(params.action);
  const isAuditable =
    tenantId &&
    params.model &&
    (params.model as string) !== "SystemAuditLog" &&
    (params.model as string) !== "ActivityLog";

  if (isAuditable && isMutation) {
    if (
      ["update", "delete"].includes(params.action) &&
      params.args?.where?.id
    ) {
      try {
        oldData = await (basePrisma as any)[params.model as string].findUnique({
          where: params.args.where,
        });
      } catch (e) {}
    }
  }

  const result = await next(params);

  if (isAuditable && isMutation) {
    try {
      let newData: any = null;
      let recordId = "bulk";

      if (["create", "update"].includes(params.action)) {
        newData = result;
        recordId = result?.id || "unknown";
      } else if (params.action === "delete") {
        recordId = oldData?.id || params.args?.where?.id || "unknown";
      }

      (basePrisma as any).systemAuditLog
        .create({
          data: {
            tenantId,
            userId: store?.userId || null,
            action: params.action,
            model: params.model as string,
            recordId,
            oldData: oldData ? JSON.parse(JSON.stringify(oldData)) : null,
            newData: newData ? JSON.parse(JSON.stringify(newData)) : null,
          },
        })
        .catch((e: any) => console.error("Audit log failed to write:", e));
    } catch (e) {}
  }

  return result;
});

export const prisma = basePrisma;
