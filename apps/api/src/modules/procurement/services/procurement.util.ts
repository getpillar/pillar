export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface NormalizedPagination {
  page: number;
  limit: number;
  skip: number;
}

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;

/**
 * Clamps incoming page/limit query options to bounded pagination offsets.
 */
export function normalizePagination(query?: {
  page?: number;
  limit?: number;
}): NormalizedPagination {
  const rawPage = Number(query?.page ?? DEFAULT_PAGE);
  const rawLimit = Number(query?.limit ?? DEFAULT_LIMIT);
  const page =
    Number.isFinite(rawPage) && rawPage >= 1
      ? Math.floor(rawPage)
      : DEFAULT_PAGE;
  const limit =
    Number.isFinite(rawLimit) && rawLimit >= 1
      ? Math.min(Math.floor(rawLimit), MAX_LIMIT)
      : DEFAULT_LIMIT;

  return {
    page,
    limit,
    skip: (page - 1) * limit,
  };
}

/**
 * Builds consistent pagination metadata, safely falling back when count is omitted.
 */
export function buildPaginationMeta(
  totalRaw: unknown,
  page: number,
  limit: number,
  fallbackCount: number,
): PaginationMeta {
  const total = typeof totalRaw === "number" ? totalRaw : fallbackCount;
  return {
    total,
    page,
    limit,
    totalPages: total === 0 ? 0 : Math.ceil(total / limit),
  };
}

/**
 * Safely converts numeric or Prisma Decimal values to finite numbers.
 */
export function toFiniteNumber(val: unknown): number {
  if (val === null || val === undefined) return 0;
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (
    typeof val === "object" &&
    "toNumber" in val &&
    typeof (val as { toNumber: () => number }).toNumber === "function"
  ) {
    const parsed = (val as { toNumber: () => number }).toNumber();
    return Number.isFinite(parsed) ? parsed : 0;
  }
  const parsed = Number(val);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Detects Prisma P2002 unique constraint violations without relying on runtime error class instances.
 */
export function isPrismaUniqueViolation(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === "P2002"
  );
}
