import { describe, it, expect, vi } from "vitest";
import {
  paginationSafetyMiddleware,
  DEFAULT_MAX_FIND_MANY_TAKE,
  type PrismaMiddlewareParams,
  type MiddlewareContext,
} from "@pillar/database";

describe("Pagination Safety Middleware", () => {
  const createMockParams = (
    operation: string,
    args: Record<string, unknown> = {},
  ): PrismaMiddlewareParams => ({
    model: "Project",
    operation,
    args,
    query: vi.fn().mockResolvedValue([]),
    context: {} as unknown as MiddlewareContext,
    opToRun: operation,
    operationWasRewritten: false,
  });

  it("injects DEFAULT_MAX_FIND_MANY_TAKE (500) when take is undefined on findMany", async () => {
    const params = createMockParams("findMany", { where: { deletedAt: null } });
    const next = vi.fn().mockResolvedValue([{ id: "1" }]);

    const result = await paginationSafetyMiddleware(params, next);

    expect(params.args.take).toBe(DEFAULT_MAX_FIND_MANY_TAKE);
    expect(params.args.take).toBe(500);
    expect(next).toHaveBeenCalledTimes(1);
    expect(result).toEqual([{ id: "1" }]);
  });

  it("injects DEFAULT_MAX_FIND_MANY_TAKE when take is explicitly null on findMany", async () => {
    const params = createMockParams("findMany", { take: null });
    const next = vi.fn().mockResolvedValue([]);

    await paginationSafetyMiddleware(params, next);

    expect(params.args.take).toBe(500);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("preserves explicitly specified lower take limit (e.g. 20)", async () => {
    const params = createMockParams("findMany", { take: 20 });
    const next = vi.fn().mockResolvedValue([]);

    await paginationSafetyMiddleware(params, next);

    expect(params.args.take).toBe(20);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("preserves explicitly specified higher take limit (e.g. 1000)", async () => {
    const params = createMockParams("findMany", { take: 1000 });
    const next = vi.fn().mockResolvedValue([]);

    await paginationSafetyMiddleware(params, next);

    expect(params.args.take).toBe(1000);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("does not alter non-findMany operations (e.g. findFirst, count, create)", async () => {
    const findFirstParams = createMockParams("findFirst", {
      where: { id: "p-1" },
    });
    const next = vi.fn().mockResolvedValue({ id: "p-1" });

    await paginationSafetyMiddleware(findFirstParams, next);

    expect(findFirstParams.args.take).toBeUndefined();
    expect(next).toHaveBeenCalledTimes(1);

    const countParams = createMockParams("count", {
      where: { status: "active" },
    });
    await paginationSafetyMiddleware(countParams, next);
    expect(countParams.args.take).toBeUndefined();
  });
});
