import type { FastifyReply } from "fastify";
import { prisma } from "@pillar/database";

export interface PaginationOptions {
  page?: number | string;
  limit?: number | string;
}

export interface NormalizedPagination {
  page: number;
  limit: number;
  skip: number;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

function parsePositiveInt(
  value: number | string | undefined,
  fallback: number,
): number {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  }
  return fallback;
}

export function normalizePagination(
  options: PaginationOptions = {},
  defaults: { page?: number; limit?: number; maxLimit?: number } = {},
): NormalizedPagination {
  const defaultPage = defaults.page ?? 1;
  const defaultLimit = defaults.limit ?? 20;
  const maxLimit = defaults.maxLimit ?? 100;

  const page = Math.max(1, parsePositiveInt(options.page, defaultPage));
  const limit = Math.min(
    maxLimit,
    Math.max(1, parsePositiveInt(options.limit, defaultLimit)),
  );

  return {
    page,
    limit,
    skip: (page - 1) * limit,
  };
}

export function buildPaginationMeta(
  page: number,
  limit: number,
  total: number,
): PaginationMeta {
  return {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  };
}

export async function findActiveProject(projectId: string, tenantId: string) {
  return prisma.project.findFirst({
    where: { id: projectId, tenantId, deletedAt: null },
    select: { id: true },
  });
}

/**
 * Sets standardized pagination headers on list responses when metadata is available.
 */
export function setPaginationHeaders(
  reply: FastifyReply,
  pagination?: Partial<PaginationMeta> | null,
): void {
  if (!pagination) return;
  if (pagination.total !== undefined) {
    reply.header("X-Total-Count", String(pagination.total));
  }
  if (pagination.page !== undefined) {
    reply.header("X-Page", String(pagination.page));
  }
  if (pagination.limit !== undefined) {
    reply.header("X-Limit", String(pagination.limit));
  }
  if (pagination.totalPages !== undefined) {
    reply.header("X-Total-Pages", String(pagination.totalPages));
  }
}
