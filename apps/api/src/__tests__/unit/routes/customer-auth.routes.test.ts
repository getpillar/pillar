/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import jwt from "@fastify/jwt";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { customerAuthRoutes } from "@/modules/portals/routes/customer-auth.routes.js";
import { prisma } from "@pillar/database";
import * as CustomerService from "@/modules/portals/services/customer.service.js";
import type { CustomerProfile } from "@pillar/shared";

vi.mock("@pillar/database", () => ({
  prisma: {
    tenant: {
      findUnique: vi.fn(),
    },
    customerAccount: {
      findFirst: vi.fn(),
    },
  },
  tenantContext: {
    getStore: vi.fn().mockReturnValue({ tenantId: undefined }),
  },
}));

vi.mock("@/modules/portals/services/customer.service.js", () => ({
  login: vi.fn(),
  register: vi.fn(),
  getCurrentCustomer: vi.fn(),
}));

describe("Customer Auth Routes (P0-6: Tenant Spoofing Prevention & Session Management)", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const tenantSlug = "apex-builders";
  const customerId = "22222222-2222-2222-2222-222222222222";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const buildApp = async () => {
    const app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);

    await app.register(jwt, {
      secret: "test-secret-key-at-least-32-characters-long",
    });

    await app.register(customerAuthRoutes, { prefix: "/customer/auth" });
    return app;
  };

  const createCustomerToken = (
    app: any,
    payload: { sub: string; tenantId: string; type?: string } = {
      sub: customerId,
      tenantId,
      type: "customer",
    },
  ) => {
    return app.jwt.sign(payload);
  };

  describe("POST /customer/auth/login", () => {
    it("rejects when X-Tenant-ID header is missing", async () => {
      const app = await buildApp();
      const res = await app.inject({
        method: "POST",
        url: "/customer/auth/login",
        payload: {
          email: "customer@example.com",
          password: "SecurePassword123!",
        },
      });

      expect(res.statusCode).toBe(400);
      const body = res.json();
      expect(body.error?.code).toBe("MISSING_TENANT");
      expect(prisma.tenant.findUnique).not.toHaveBeenCalled();
    });

    it("rejects when X-Tenant-ID header has invalid characters", async () => {
      const app = await buildApp();
      const res = await app.inject({
        method: "POST",
        url: "/customer/auth/login",
        headers: {
          "x-tenant-id": "invalid/tenant;select*from",
        },
        payload: {
          email: "customer@example.com",
          password: "SecurePassword123!",
        },
      });

      expect(res.statusCode).toBe(400);
      const body = res.json();
      expect(body.error?.code).toBe("INVALID_TENANT");
      expect(prisma.tenant.findUnique).not.toHaveBeenCalled();
    });

    it("rejects with 404 when tenant UUID does not exist in database", async () => {
      (prisma.tenant.findUnique as any).mockResolvedValue(null);

      const app = await buildApp();
      const res = await app.inject({
        method: "POST",
        url: "/customer/auth/login",
        headers: {
          "x-tenant-id": tenantId,
        },
        payload: {
          email: "customer@example.com",
          password: "SecurePassword123!",
        },
      });

      expect(res.statusCode).toBe(404);
      const body = res.json();
      expect(body.error?.message).toContain("Tenant not found");
      expect(prisma.tenant.findUnique).toHaveBeenCalledWith({
        where: { id: tenantId },
        select: { id: true, slug: true, settings: true },
      });
      expect(CustomerService.login).not.toHaveBeenCalled();
    });

    it("rejects with 403 when tenant has disabled customer portal in settings", async () => {
      (prisma.tenant.findUnique as any).mockResolvedValue({
        id: tenantId,
        slug: tenantSlug,
        settings: { disableCustomerPortal: true },
      });

      const app = await buildApp();
      const res = await app.inject({
        method: "POST",
        url: "/customer/auth/login",
        headers: {
          "x-tenant-id": tenantId,
        },
        payload: {
          email: "customer@example.com",
          password: "SecurePassword123!",
        },
      });

      expect(res.statusCode).toBe(403);
      const body = res.json();
      expect(body.error?.message).toContain(
        "Customer portal access is disabled",
      );
      expect(CustomerService.login).not.toHaveBeenCalled();
    });

    it("allows login with valid tenant UUID and returns token", async () => {
      (prisma.tenant.findUnique as any).mockResolvedValue({
        id: tenantId,
        slug: tenantSlug,
        settings: {},
      });

      (CustomerService.login as any).mockResolvedValue({
        data: {
          customer: {
            id: "cust-1",
            email: "customer@example.com",
            firstName: "Jane",
            lastName: "Doe",
          },
          token: "jwt-token-123",
        },
      });

      const app = await buildApp();
      const res = await app.inject({
        method: "POST",
        url: "/customer/auth/login",
        headers: {
          "x-tenant-id": tenantId,
        },
        payload: {
          email: "customer@example.com",
          password: "SecurePassword123!",
        },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.token).toBe("jwt-token-123");
      expect(CustomerService.login).toHaveBeenCalledWith(
        tenantId,
        expect.objectContaining({ email: "customer@example.com" }),
        expect.any(Function),
      );
    });

    it("allows login using tenant slug and resolves to canonical tenant UUID", async () => {
      (prisma.tenant.findUnique as any).mockResolvedValue({
        id: tenantId,
        slug: tenantSlug,
        settings: {},
      });

      (CustomerService.login as any).mockResolvedValue({
        data: {
          customer: {
            id: "cust-1",
            email: "customer@example.com",
            firstName: "Jane",
            lastName: "Doe",
          },
          token: "jwt-token-456",
        },
      });

      const app = await buildApp();
      const res = await app.inject({
        method: "POST",
        url: "/customer/auth/login",
        headers: {
          "x-tenant-id": tenantSlug,
        },
        payload: {
          email: "customer@example.com",
          password: "SecurePassword123!",
        },
      });

      expect(res.statusCode).toBe(200);
      expect(prisma.tenant.findUnique).toHaveBeenCalledWith({
        where: { slug: tenantSlug },
        select: { id: true, slug: true, settings: true },
      });
      // Verified canonical tenantId is forwarded
      expect(CustomerService.login).toHaveBeenCalledWith(
        tenantId,
        expect.anything(),
        expect.any(Function),
      );
    });
  });

  describe("POST /customer/auth/register", () => {
    it("rejects registration when X-Tenant-ID header is missing", async () => {
      const app = await buildApp();
      const res = await app.inject({
        method: "POST",
        url: "/customer/auth/register",
        payload: {
          email: "new@example.com",
          password: "Password123!",
          firstName: "John",
          lastName: "Smith",
        },
      });

      expect(res.statusCode).toBe(400);
      const body = res.json();
      expect(body.error?.code).toBe("MISSING_TENANT");
      expect(CustomerService.register).not.toHaveBeenCalled();
    });

    it("rejects registration when tenant does not exist", async () => {
      (prisma.tenant.findUnique as any).mockResolvedValue(null);

      const app = await buildApp();
      const res = await app.inject({
        method: "POST",
        url: "/customer/auth/register",
        headers: {
          "x-tenant-id": "00000000-0000-0000-0000-000000000000",
        },
        payload: {
          email: "new@example.com",
          password: "Password123!",
          firstName: "John",
          lastName: "Smith",
        },
      });

      expect(res.statusCode).toBe(404);
      expect(CustomerService.register).not.toHaveBeenCalled();
    });

    it("rejects registration when tenant settings disallow customer registration", async () => {
      (prisma.tenant.findUnique as any).mockResolvedValue({
        id: tenantId,
        slug: tenantSlug,
        settings: { allowCustomerRegistration: false },
      });

      const app = await buildApp();
      const res = await app.inject({
        method: "POST",
        url: "/customer/auth/register",
        headers: {
          "x-tenant-id": tenantId,
        },
        payload: {
          email: "new@example.com",
          password: "Password123!",
          firstName: "John",
          lastName: "Smith",
        },
      });

      expect(res.statusCode).toBe(403);
      const body = res.json();
      expect(body.error?.message).toContain(
        "Customer registration is disabled",
      );
      expect(CustomerService.register).not.toHaveBeenCalled();
    });

    it("allows registration under verified tenant", async () => {
      (prisma.tenant.findUnique as any).mockResolvedValue({
        id: tenantId,
        slug: tenantSlug,
        settings: {},
      });

      (CustomerService.register as any).mockResolvedValue({
        data: {
          id: "cust-new-1",
          email: "new@example.com",
        },
      });

      const app = await buildApp();
      const res = await app.inject({
        method: "POST",
        url: "/customer/auth/register",
        headers: {
          "x-tenant-id": tenantId,
        },
        payload: {
          email: "new@example.com",
          password: "Password123!",
          firstName: "John",
          lastName: "Smith",
        },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.id).toBe("cust-new-1");
      expect(CustomerService.register).toHaveBeenCalledWith(
        tenantId,
        expect.objectContaining({ email: "new@example.com" }),
      );
    });

    it("handles conflict when customer account already exists", async () => {
      (prisma.tenant.findUnique as any).mockResolvedValue({
        id: tenantId,
        slug: tenantSlug,
        settings: {},
      });

      (CustomerService.register as any).mockResolvedValue({
        error: "CONFLICT",
        message: "Customer account already exists",
      });

      const app = await buildApp();
      const res = await app.inject({
        method: "POST",
        url: "/customer/auth/register",
        headers: {
          "x-tenant-id": tenantId,
        },
        payload: {
          email: "existing@example.com",
          password: "Password123!",
          firstName: "John",
          lastName: "Smith",
        },
      });

      expect(res.statusCode).toBe(409);
      const body = res.json();
      expect(body.error?.code).toBe("CONFLICT");
    });
  });

  describe("GET /customer/auth/me", () => {
    it("rejects with 401 when Authorization header is missing", async () => {
      const app = await buildApp();
      const res = await app.inject({
        method: "GET",
        url: "/customer/auth/me",
      });

      expect(res.statusCode).toBe(401);
      const body = res.json();
      expect(body.error?.code).toBe("UNAUTHORIZED");
      expect(CustomerService.getCurrentCustomer).not.toHaveBeenCalled();
    });

    it("rejects with 401 when Authorization token is malformed", async () => {
      const app = await buildApp();
      const res = await app.inject({
        method: "GET",
        url: "/customer/auth/me",
        headers: {
          authorization: "Bearer invalid.jwt.token",
        },
      });

      expect(res.statusCode).toBe(401);
      const body = res.json();
      expect(body.error?.code).toBe("UNAUTHORIZED");
      expect(CustomerService.getCurrentCustomer).not.toHaveBeenCalled();
    });

    it("rejects with 403 when token payload type is not 'customer'", async () => {
      const app = await buildApp();
      const token = createCustomerToken(app, {
        sub: "user-123",
        tenantId,
        type: "user",
      });

      const res = await app.inject({
        method: "GET",
        url: "/customer/auth/me",
        headers: {
          authorization: `Bearer ${token}`,
        },
      });

      expect(res.statusCode).toBe(403);
      const body = res.json();
      expect(body.error?.code).toBe("FORBIDDEN");
      expect(body.error?.message).toContain(
        "Only customers can access this route",
      );
      expect(CustomerService.getCurrentCustomer).not.toHaveBeenCalled();
    });

    it("rejects with 401 when customer account is inactive or not found in database", async () => {
      (prisma.customerAccount.findFirst as any).mockResolvedValue(null);

      const app = await buildApp();
      const token = createCustomerToken(app);

      const res = await app.inject({
        method: "GET",
        url: "/customer/auth/me",
        headers: {
          authorization: `Bearer ${token}`,
        },
      });

      expect(res.statusCode).toBe(401);
      const body = res.json();
      expect(body.error?.code).toBe("UNAUTHORIZED");
      expect(CustomerService.getCurrentCustomer).not.toHaveBeenCalled();
    });

    it("returns 200 with customer profile when valid customer token provided", async () => {
      (prisma.customerAccount.findFirst as any).mockResolvedValue({
        id: customerId,
        tenantId,
        email: "customer@example.com",
        isActive: true,
      });

      const mockProfile: CustomerProfile = {
        id: customerId,
        email: "customer@example.com",
        firstName: "Jane",
        lastName: "Doe",
        phone: "+1-555-123-4567",
        profilePicture: "https://example.com/avatar.jpg",
        tenantId,
        tenantName: "Apex Builders",
        tenantSlug: "apex-builders",
        isActive: true,
        lastLoginAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      (CustomerService.getCurrentCustomer as any).mockResolvedValue({
        data: mockProfile,
      });

      const app = await buildApp();
      const token = createCustomerToken(app);

      const res = await app.inject({
        method: "GET",
        url: "/customer/auth/me",
        headers: {
          authorization: `Bearer ${token}`,
        },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.id).toBe(customerId);
      expect(body.data.email).toBe("customer@example.com");
      expect(body.data.tenantName).toBe("Apex Builders");
      expect(CustomerService.getCurrentCustomer).toHaveBeenCalledWith(
        tenantId,
        customerId,
      );
    });

    it("also responds successfully on alias /customer/auth/auth/me", async () => {
      (prisma.customerAccount.findFirst as any).mockResolvedValue({
        id: customerId,
        tenantId,
        email: "customer@example.com",
        isActive: true,
      });

      const mockProfile: CustomerProfile = {
        id: customerId,
        email: "customer@example.com",
        firstName: "Jane",
        lastName: "Doe",
        phone: null,
        profilePicture: null,
        tenantId,
        isActive: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      (CustomerService.getCurrentCustomer as any).mockResolvedValue({
        data: mockProfile,
      });

      const app = await buildApp();
      const token = createCustomerToken(app);

      const res = await app.inject({
        method: "GET",
        url: "/customer/auth/auth/me",
        headers: {
          authorization: `Bearer ${token}`,
        },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.id).toBe(customerId);
    });

    it("returns 404 when getCurrentCustomer reports customer not found", async () => {
      (prisma.customerAccount.findFirst as any).mockResolvedValue({
        id: customerId,
        tenantId,
        email: "customer@example.com",
        isActive: true,
      });

      (CustomerService.getCurrentCustomer as any).mockResolvedValue({
        error: "NOT_FOUND",
        message: "Customer not found",
      });

      const app = await buildApp();
      const token = createCustomerToken(app);

      const res = await app.inject({
        method: "GET",
        url: "/customer/auth/me",
        headers: {
          authorization: `Bearer ${token}`,
        },
      });

      expect(res.statusCode).toBe(404);
      const body = res.json();
      expect(body.error?.message).toContain("Customer not found");
    });
  });
});
