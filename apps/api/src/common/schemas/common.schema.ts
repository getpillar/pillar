import { z } from "zod";

//  Reusable Query Schemas

/**
 * Pagination query parameters with safe defaults and bounds.
 */
export const paginationQuerySchema = z.object({
  page: z
    .string()
    .or(z.number())
    .default("1")
    .transform(Number)
    .pipe(z.number().int().min(1)),
  limit: z
    .string()
    .or(z.number())
    .default("20")
    .transform(Number)
    .pipe(z.number().int().min(1).max(100)),
});
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

/**
 * Common search + pagination query with optional status filter.
 */
export const listQuerySchema = paginationQuerySchema.extend({
  search: z.string().optional(),
  status: z.string().optional(),
});
export type ListQuery = z.infer<typeof listQuerySchema>;

//  Reusable Param Schemas

/**
 * UUID route param validation.
 */
export const idParamSchema = z.object({
  id: z.string().uuid("Invalid resource ID"),
});

/**
 * Project-scoped route param validation.
 */
export const projectIdParamSchema = z.object({
  projectId: z.string().uuid("Invalid project ID"),
});

/**
 * Combined project + resource ID params.
 */
export const projectResourceParamSchema = z.object({
  projectId: z.string().uuid("Invalid project ID"),
  id: z.string().uuid("Invalid resource ID"),
});

// Reusable Response Schemas

/**
 * Standard single-entity or generic success response schema envelope ({ success: true, data }).
 */
export const successResponseSchema = <T extends z.ZodTypeAny = z.ZodUnknown>(
  dataSchema?: T,
) =>
  z.object({
    success: z.literal(true),
    data: dataSchema ?? z.unknown(),
  });

/**
 * Standard paginated response schema envelope ({ success: true, data: [...], pagination: { ... } }).
 */
export const paginatedResponseSchema = <T extends z.ZodTypeAny = z.ZodUnknown>(
  itemSchema?: T,
) =>
  z.object({
    success: z.literal(true),
    data: z.array(itemSchema ?? z.unknown()),
    pagination: z.object({
      page: z.number().int(),
      limit: z.number().int(),
      total: z.number().int(),
      totalPages: z.number().int(),
    }),
  });

/**
 * Standard error response schema envelope ({ success: false, error: { code, message, details? } }).
 */
export const errorResponseSchema = z.object({
  success: z.literal(false),
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
