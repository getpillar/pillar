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

    app.get("/prisma-p2000", async () => {
      throw new Prisma.PrismaClientKnownRequestError(
        "Value too long for column 'title'",
        { code: "P2000", clientVersion: "5.22.0" },
      );
    });

    app.get("/prisma-p2003", async () => {
      throw new Prisma.PrismaClientKnownRequestError(
        "Foreign key constraint failed on field 'projectId'",
        { code: "P2003", clientVersion: "5.22.0" },
      );
    });

    app.get("/prisma-p2014", async () => {
      throw new Prisma.PrismaClientKnownRequestError(
        "Required relation violation",
        { code: "P2014", clientVersion: "5.22.0" },
      );
    });

    app.get("/prisma-p2024", async () => {
      throw new Prisma.PrismaClientKnownRequestError(
        "Timed out fetching a new connection from the connection pool",
        { code: "P2024", clientVersion: "5.22.0" },
      );
    });

    app.get("/prisma-p2034", async () => {
      throw new Prisma.PrismaClientKnownRequestError(
        "Transaction failed due to write conflict",
        { code: "P2034", clientVersion: "5.22.0" },
      );
    });

    app.get("/prisma-unknown-code", async () => {
      throw new Prisma.PrismaClientKnownRequestError(
        "Sensitive internal SQL error detail",
        { code: "P9999", clientVersion: "5.22.0" },
      );
    });

    app.get("/prisma-validation", async () => {
      throw new Prisma.PrismaClientValidationError(
        "Argument where: Unknown field 'secretColumn' on model User",
        { clientVersion: "5.22.0" },
      );
    });

    app.get("/prisma-initialization", async () => {
      throw new Prisma.PrismaClientInitializationError(
        "Can't reach database server at postgres://user:pass@10.0.0.5:5432/db",
        "5.22.0",
        "P1001",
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

  it("should handle Prisma P2000 (Value too long -> 400)", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/prisma-p2000",
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      success: false,
      error: {
        code: "BAD_REQUEST",
        message: "Input value exceeds maximum allowed column length",
      },
    });
  });

  it("should handle Prisma P2003 (Foreign key constraint -> 409)", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/prisma-p2003",
    });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({
      success: false,
      error: {
        code: "CONFLICT",
        message: "Foreign key constraint failed",
      },
    });
  });

  it("should handle Prisma P2014 (Relation violation -> 409)", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/prisma-p2014",
    });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({
      success: false,
      error: {
        code: "CONFLICT",
        message: "Relation violation",
      },
    });
  });

  it("should handle Prisma P2024 (Connection pool timeout -> 503)", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/prisma-p2024",
    });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({
      success: false,
      error: {
        code: "SERVICE_UNAVAILABLE",
        message: "Database connection pool timed out. Please retry.",
      },
    });
  });

  it("should handle Prisma P2034 (Transaction conflict -> 409)", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/prisma-p2034",
    });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({
      success: false,
      error: {
        code: "CONFLICT",
        message: "Transaction write conflict. Please retry.",
      },
    });
  });

  it("should sanitize PrismaClientValidationError to 400 without exposing schema internals", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/prisma-validation",
    });

    expect(response.statusCode).toBe(400);
    const body = response.json();
    expect(body).toEqual({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid database query parameters",
      },
    });
    expect(body.error.message).not.toContain("secretColumn");
  });

  it("should sanitize PrismaClientInitializationError to 503 without leaking credentials", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/prisma-initialization",
    });

    expect(response.statusCode).toBe(503);
    const body = response.json();
    expect(body).toEqual({
      success: false,
      error: {
        code: "SERVICE_UNAVAILABLE",
        message: "Database service unavailable",
      },
    });
    expect(body.error.message).not.toContain("postgres://");
  });

  it("should obscure unmapped Prisma known request errors as 500 in non-dev mode", async () => {
    const originalEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";

    const response = await app.inject({
      method: "GET",
      url: "/prisma-unknown-code",
    });

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      success: false,
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Internal server error",
      },
    });

    process.env.NODE_ENV = originalEnv;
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
