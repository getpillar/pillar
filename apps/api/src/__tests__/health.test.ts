import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { buildApp } from "../app.js";
import { prisma } from "@pillar/database";

describe("Health Check API", () => {
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    // Build the Fastify instance for testing
    app = await buildApp();
    await app.ready();
  });

  afterAll(async () => {
    // Close the app and disconnect from the DB
    if (app) await app.close();
    await prisma.$disconnect();
  });

  it("should return 200 OK and a timestamp from /health", async () => {
    const response = await app.inject({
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
