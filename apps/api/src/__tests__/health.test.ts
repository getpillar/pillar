import { describe, it, expect, beforeAll } from "vitest";
import {
  getTestContext,
  TestContext,
} from "@/__tests__/helpers/test-helpers.js";

describe("Health Check API", () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await getTestContext();
  });

  it("should return 200 OK and a timestamp from /health", async () => {
    const response = await ctx.app.inject({
      method: "GET",
      url: "/health",
    });

    expect(response.statusCode).toBe(200);

    const body = response.json();
    expect(body).toHaveProperty("status", "ok");
    expect(body).toHaveProperty("timestamp");
    expect(new Date(body.timestamp).getTime()).toBeGreaterThan(0); // Valid date
  });
});
