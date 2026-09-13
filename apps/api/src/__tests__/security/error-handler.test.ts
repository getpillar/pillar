import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { FastifyInstance } from "fastify";
import { ZodError } from "zod";
import { Prisma } from "@pillar/database";

describe("Error Handler", () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = (await import("fastify")).default();
    const { errorHandler } = await import("@/plugins/error.plugin.js");
    await app.register(errorHandler);

    app.post("/validation", async () => {
      throw new ZodError([
        { code: "custom", message: "Test validation error", path: ["name"] },
      ]);
    });

    app.get("/prisma-not-found", async () => {
      throw new Prisma.PrismaClientKnownRequestError("Record not found", {
        code: "P2025",
        clientVersion: "5",
      });
    });

    app.get("/prisma-conflict", async () => {
      throw new Prisma.PrismaClientKnownRequestError(
        "Unique constraint failed",
        {
          code: "P2002",
          clientVersion: "5",
          meta: { target: ["email"] },
        },
      );
    });

    app.get("/jwt", async () => {
      const error = new Error("Unauthorized") as Error & {
        code: string;
        statusCode?: number;
      };
      error.code = "FST_JWT_AUTHORIZATION_TOKEN_INVALID";
      throw error;
    });

    app.post("/payload-too-large", async () => {
      const error = new Error("Payload Too Large") as Error & {
        code: string;
        statusCode?: number;
      };
      error.statusCode = 413;
      error.code = "FST_ERR_CTP_BODY_TOO_LARGE";
      throw error;
    });

    app.get("/generic", async () => {
      throw new Error("Something went horribly wrong");
    });

    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it("should handle Zod/Fastify validation errors", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/validation",
      payload: {},
    });

    expect(response.statusCode).toBe(400);
    const error = response.json().error;
    expect(error.code).toBe("VALIDATION_ERROR");
  });

  it("should handle Prisma P2025 (Not Found)", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/prisma-not-found",
    });

    expect(response.statusCode).toBe(404);
    const error = response.json().error;
    expect(error.code).toBe("NOT_FOUND");
    expect(error.message).toContain("not found");
  });

  it("should handle Prisma P2002 (Conflict)", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/prisma-conflict",
    });

    expect(response.statusCode).toBe(409);
    const error = response.json().error;
    expect(error.code).toBe("CONFLICT");
    expect(error.message).toContain("already exists");
  });

  it("should handle JWT Unauthorized errors", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/jwt",
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe("UNAUTHORIZED");
  });

  it("should handle Payload Too Large (413)", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/payload-too-large",
      payload: { data: "test" },
    });

    expect(response.statusCode).toBe(413);
  });

  it("should handle unhandled 500 errors and obscure details in production mode", async () => {
    const originalEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";

    const response = await app.inject({
      method: "GET",
      url: "/generic",
    });

    expect(response.statusCode).toBe(500);
    const error = response.json().error;
    expect(error.code).toBe("INTERNAL_SERVER_ERROR");
    expect(error.message).toBe("Internal server error");
    expect(error).not.toHaveProperty("stack");

    process.env.NODE_ENV = originalEnv;
  });

  it("should handle unhandled 500 errors and obscure details in staging mode (PROD-018)", async () => {
    const originalEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "staging";

    const response = await app.inject({
      method: "GET",
      url: "/generic",
    });

    expect(response.statusCode).toBe(500);
    const error = response.json().error;
    expect(error.code).toBe("INTERNAL_SERVER_ERROR");
    expect(error.message).toBe("Internal server error");
    expect(error).not.toHaveProperty("stack");

    process.env.NODE_ENV = originalEnv;
  });

  it("should preserve error details in development mode for developer debugging", async () => {
    const originalEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "development";

    const response = await app.inject({
      method: "GET",
      url: "/generic",
    });

    expect(response.statusCode).toBe(500);
    const error = response.json().error;
    expect(error.code).toBe("INTERNAL_SERVER_ERROR");
    expect(error.message).toBe("Something went horribly wrong");

    process.env.NODE_ENV = originalEnv;
  });
});
