import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import jwt from "@fastify/jwt";
import fastifyCookie from "@fastify/cookie";
import * as argon2 from "argon2";
import { xssSanitizerPlugin } from "@/plugins/xss.plugin.js";
import { authRoutes } from "@/modules/auth/routes/auth.routes.js";
import * as AuthService from "@/modules/auth/services/auth.service.js";

vi.mock("@/common/redis.js", () => {
  const mockRedis = {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue("OK"),
    del: vi.fn().mockResolvedValue(1),
    incr: vi.fn().mockResolvedValue(1),
    expire: vi.fn().mockResolvedValue(1),
    pttl: vi.fn().mockResolvedValue(-1),
    on: vi.fn(),
    status: "ready",
  };
  return {
    redis: mockRedis,
    createRedisConnection: vi.fn(() => mockRedis),
  };
});

vi.mock("@/common/queues.js", () => ({
  systemQueue: { add: vi.fn() },
  emailQueue: { add: vi.fn() },
  pdfQueue: { add: vi.fn() },
  DEFAULT_JOB_OPTIONS: {},
}));

vi.mock("@/common/utils/rate-limiter.util.js", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/common/utils/rate-limiter.util.js")
    >();
  return {
    ...actual,
    enforceRateLimit: vi.fn().mockResolvedValue(true),
    enforceAccountLockout: vi.fn().mockResolvedValue(true),
    recordAccountLockoutFailure: vi.fn().mockResolvedValue(true),
  };
});

describe("xssSanitizerPlugin — Password Exemption", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sanitizes non-credential body and query strings while preserving password fields verbatim", async () => {
    const app = Fastify();
    await app.register(xssSanitizerPlugin);

    app.post("/echo", async (request) => {
      return {
        body: request.body,
        query: request.query,
      };
    });

    const complexPassword = "P@ss<script>alert(1)</script>&\"'123!";
    const res = await app.inject({
      method: "POST",
      url: "/echo?search=<script>xss</script>&password=<script>queryPwd</script>",
      payload: {
        name: "<script>alert('xss')</script>John",
        password: complexPassword,
        currentPassword: "Old<Pass>&\"'1!",
        newPassword: "New<Pass>&\"'2!",
        confirmPassword: "New<Pass>&\"'2!",
        oldPassword: "Legacy<Pass>0!",
        nested: {
          note: "<img src=x onerror=alert(1)>",
          password: "Nested<Pass>&123!",
        },
      },
    });

    expect(res.statusCode).toBe(200);
    const json = res.json();

    // Non-password body & query fields are still sanitized
    expect(json.body.name).not.toContain("<script>");
    expect(json.body.nested.note).not.toContain("onerror");
    expect(json.query.search).not.toContain("<script>");
    // Query params must NOT exempt password
    expect(json.query.password).not.toContain("<script>");

    // Body password fields round-trip 100% verbatim
    expect(json.body.password).toBe(complexPassword);
    expect(json.body.currentPassword).toBe("Old<Pass>&\"'1!");
    expect(json.body.newPassword).toBe("New<Pass>&\"'2!");
    expect(json.body.confirmPassword).toBe("New<Pass>&\"'2!");
    expect(json.body.oldPassword).toBe("Legacy<Pass>0!");
    expect(json.body.nested.password).toBe("Nested<Pass>&123!");
  });

  it("still sanitizes non-string values passed under a password key", async () => {
    const app = Fastify();
    await app.register(xssSanitizerPlugin);

    app.post("/echo", async (request) => request.body);

    const res = await app.inject({
      method: "POST",
      url: "/echo",
      payload: {
        password: { evil: "<script>alert(1)</script>" },
      },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().password.evil).not.toContain("<script>");
  });

  it("round-trips passwords containing <>&\"' through authRoutes + Argon2 without corruption", async () => {
    const app = Fastify();
    await app.register(fastifyCookie);
    await app.register(jwt, {
      secret: "super-secret-jwt-signing-key-for-tests-32-chars",
    });
    await app.register(xssSanitizerPlugin);
    await app.register(authRoutes, { prefix: "/api/v1/auth" });

    const rawPassword = "Str0ng<Pass>&\"'Word!";
    let capturedRegisteredPassword = "";

    const registerSpy = vi
      .spyOn(AuthService, "registerUser")
      .mockImplementationOnce(async (input) => {
        capturedRegisteredPassword = input.password;
        const hash = await argon2.hash(input.password);
        expect(await argon2.verify(hash, rawPassword)).toBe(true);
        return {
          data: {
            user: {
              id: "usr-1",
              email: input.email,
              name: input.name,
              passwordHash: hash,
              avatarUrl: null,
              phone: null,
              isActive: true,
              lastLoginAt: null,
              createdAt: new Date(),
              updatedAt: new Date(),
            },
            tenant: {
              id: "ten-1",
              name: input.tenantName,
              slug: "acme",
              plan: "free",
              baseCurrency: "USD",
              settings: {},
              logoUrl: null,
              createdAt: new Date(),
              updatedAt: new Date(),
            },
            tokens: {
              accessToken: "acc-1",
              refreshToken: "ref-1",
              expiresIn: 900,
            },
          },
        };
      });

    const loginSpy = vi
      .spyOn(AuthService, "loginUser")
      .mockImplementationOnce(async (input) => {
        expect(input.password).toBe(rawPassword);
        return {
          data: {
            user: {
              id: "usr-1",
              email: input.email,
              name: "Jane Builder",
              passwordHash: "hash",
              avatarUrl: null,
              phone: null,
              isActive: true,
              lastLoginAt: null,
              createdAt: new Date(),
              updatedAt: new Date(),
              memberships: [
                {
                  id: "mem-1",
                  tenantId: "ten-1",
                  userId: "usr-1",
                  role: "owner",
                  permissions: [],
                  joinedAt: new Date(),
                  tenant: {
                    id: "ten-1",
                    name: "Acme",
                    slug: "acme",
                    plan: "free",
                    baseCurrency: "USD",
                    settings: {},
                    logoUrl: null,
                    createdAt: new Date(),
                    updatedAt: new Date(),
                  },
                },
              ],
            },
            defaultMembership: {
              id: "mem-1",
              tenantId: "ten-1",
              userId: "usr-1",
              role: "owner",
              permissions: [],
              joinedAt: new Date(),
              tenant: {
                id: "ten-1",
                name: "Acme",
                slug: "acme",
                plan: "free",
                baseCurrency: "USD",
                settings: {},
                logoUrl: null,
                createdAt: new Date(),
                updatedAt: new Date(),
              },
            },
            tokens: {
              accessToken: "acc-2",
              refreshToken: "ref-2",
              expiresIn: 900,
            },
          },
        };
      });

    const regRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      payload: {
        email: "jane@acme.com",
        password: rawPassword,
        name: "Jane <script>Builder</script>",
        tenantName: "Acme Builders",
      },
    });
    expect(regRes.statusCode).toBe(201);
    expect(capturedRegisteredPassword).toBe(rawPassword);
    expect(registerSpy).toHaveBeenCalledTimes(1);

    const loginRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: {
        email: "jane@acme.com",
        password: rawPassword,
      },
    });
    expect(loginRes.statusCode).toBe(200);
    expect(loginSpy).toHaveBeenCalledTimes(1);
  });
});
