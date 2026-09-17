/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import { requireCustomer } from "@/common/middleware/customer-auth.guard.js";
import { prisma, tenantContext } from "@pillar/database";

vi.mock("@pillar/database", () => ({
  prisma: {
    customerAccount: {
      findFirst: vi.fn(),
    },
  },
  tenantContext: {
    getStore: vi.fn(),
  },
}));

describe("Customer Auth Guard (P0-5: Tenant Isolation)", () => {
  const tenantA = "11111111-1111-1111-1111-111111111111";
  const tenantB = "22222222-2222-2222-2222-222222222222";
  const customerId = "33333333-3333-3333-3333-333333333333";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const buildApp = async (jwtVerifyMock: () => Promise<any>) => {
    const app = Fastify();

    app.addHook("onRequest", async (request) => {
      (request as any).jwtVerify = jwtVerifyMock;
    });

    app.get(
      "/customer-protected",
      { preHandler: requireCustomer },
      async (request) => ({
        success: true,
        customerId: request.customerId,
        tenantId: request.tenantId,
      }),
    );

    return app;
  };

  it("allows access when customer exists, is active, and tenantId matches", async () => {
    const mockCustomer = {
      id: customerId,
      tenantId: tenantA,
      email: "cust@example.com",
      isActive: true,
    };

    (prisma.customerAccount.findFirst as any).mockResolvedValue(mockCustomer);

    const app = await buildApp(async () => ({
      sub: customerId,
      tenantId: tenantA,
      type: "customer",
    }));

    const res = await app.inject({
      method: "GET",
      url: "/customer-protected",
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.customerId).toBe(customerId);
    expect(body.tenantId).toBe(tenantA);

    expect(prisma.customerAccount.findFirst).toHaveBeenCalledWith({
      where: {
        id: customerId,
        tenantId: tenantA,
      },
    });
  });

  it("rejects cross-tenant access when token claims tenantB but customer belongs to tenantA", async () => {
    // When queried with id: customerId AND tenantId: tenantB, DB finds nothing
    (prisma.customerAccount.findFirst as any).mockResolvedValue(null);

    const app = await buildApp(async () => ({
      sub: customerId,
      tenantId: tenantB, // Attacker claims Tenant B with Customer ID from Tenant A
      type: "customer",
    }));

    const res = await app.inject({
      method: "GET",
      url: "/customer-protected",
    });

    expect(res.statusCode).toBe(401);
    const body = res.json();
    expect(body.error?.message).toContain(
      "Customer account inactive, not found, or tenant mismatch",
    );

    expect(prisma.customerAccount.findFirst).toHaveBeenCalledWith({
      where: {
        id: customerId,
        tenantId: tenantB,
      },
    });
  });

  it("rejects when customer account exists but has isActive = false", async () => {
    const mockCustomer = {
      id: customerId,
      tenantId: tenantA,
      isActive: false,
    };

    (prisma.customerAccount.findFirst as any).mockResolvedValue(mockCustomer);

    const app = await buildApp(async () => ({
      sub: customerId,
      tenantId: tenantA,
      type: "customer",
    }));

    const res = await app.inject({
      method: "GET",
      url: "/customer-protected",
    });

    expect(res.statusCode).toBe(401);
    const body = res.json();
    expect(body.error?.message).toContain(
      "Customer account inactive, not found, or tenant mismatch",
    );
  });

  it("rejects non-customer tokens (e.g. employee user or subcontractor) with 403 Forbidden", async () => {
    const app = await buildApp(async () => ({
      sub: "user-123",
      tenantId: tenantA,
      type: "subcontractor",
    }));

    const res = await app.inject({
      method: "GET",
      url: "/customer-protected",
    });

    expect(res.statusCode).toBe(403);
    const body = res.json();
    expect(body.error?.message).toContain(
      "Only customers can access this route",
    );
    expect(prisma.customerAccount.findFirst).not.toHaveBeenCalled();
  });

  it("rejects tokens with missing sub or tenantId payload claims", async () => {
    const app = await buildApp(async () => ({
      sub: "",
      tenantId: tenantA,
      type: "customer",
    }));

    const res = await app.inject({
      method: "GET",
      url: "/customer-protected",
    });

    expect(res.statusCode).toBe(401);
    const body = res.json();
    expect(body.error?.message).toContain("Invalid token payload");
    expect(prisma.customerAccount.findFirst).not.toHaveBeenCalled();
  });

  it("rejects when JWT verification fails or token is missing", async () => {
    const app = await buildApp(async () => {
      throw new Error("jwt signature invalid");
    });

    const res = await app.inject({
      method: "GET",
      url: "/customer-protected",
    });

    expect(res.statusCode).toBe(401);
    const body = res.json();
    expect(body.error?.message).toContain("Invalid or missing token");
    expect(prisma.customerAccount.findFirst).not.toHaveBeenCalled();
  });

  it("synchronizes verified tenantId to tenantContext store if present", async () => {
    const store = { tenantId: "", userId: "" };
    (tenantContext.getStore as any).mockReturnValue(store);

    const mockCustomer = {
      id: customerId,
      tenantId: tenantA,
      isActive: true,
    };
    (prisma.customerAccount.findFirst as any).mockResolvedValue(mockCustomer);

    const app = await buildApp(async () => ({
      sub: customerId,
      tenantId: tenantA,
      type: "customer",
    }));

    const res = await app.inject({
      method: "GET",
      url: "/customer-protected",
    });

    expect(res.statusCode).toBe(200);
    expect(store.tenantId).toBe(tenantA);
  });
});
