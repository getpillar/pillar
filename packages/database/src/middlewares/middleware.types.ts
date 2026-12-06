import { Prisma, PrismaClient } from "@prisma/client";
import type { RequestTelemetry, DbLogger } from "../index.js";

export type DynamicPrisma = Record<
  string,
  {
    findFirst: (args: unknown) => Promise<unknown>;
    [key: string]: ((args: unknown) => Promise<unknown>) | undefined;
  }
>;

export type DynamicArgs = Record<string, unknown>;

export interface MiddlewareContext {
  tenantId?: string;
  userId?: string;
  telemetry?: RequestTelemetry;
  tx?: Prisma.TransactionClient;
  basePrisma: PrismaClient;
  dbLogger: DbLogger;
  tenantModels: string[];
  softDeletableModels: string[];
  dbEventEmitter: import("node:events").EventEmitter;
  captureOldData?: boolean;
}

export interface PrismaMiddlewareParams {
  model: string;
  operation: string;
  args: DynamicArgs;
  query: (args: unknown) => Promise<unknown>;
  context: MiddlewareContext;
  opToRun: string;
  operationWasRewritten: boolean;
}

export type PrismaMiddleware = (
  params: PrismaMiddlewareParams,
  next: () => Promise<unknown>,
) => Promise<unknown>;
