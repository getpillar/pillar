import { describe, it, expect } from "vitest";
import Fastify from "fastify";
import {
  requireRoles,
  requirePermissions,
  requireAnyPermission,
} from "@/plugins/rbac.plugin.js";
import { Role, Permission } from "@pillar/shared";

describe("rbac.plugin", () => {
  const buildTestApp = async () => {
    const app = Fastify();
    app.decorateRequest("userRole", undefined);
    app.decorateRequest("userPermissions", undefined);

    // Endpoint testing requireRoles
    app.get(
      "/test/roles",
      { preHandler: [requireRoles([Role.Admin, Role.Manager])] },
      async () => ({ success: true }),
    );

    // Endpoint testing requirePermissions
    app.get(
      "/test/permissions",
      { preHandler: [requirePermissions([Permission.MANAGE_BUDGET])] },
      async () => ({ success: true }),
    );

    // Endpoint testing requireAnyPermission
    app.get(
      "/test/any-permission",
      {
        preHandler: [
          requireAnyPermission([
            Permission.MANAGE_ROLES,
            Permission.MANAGE_USERS,
          ]),
        ],
      },
      async () => ({ success: true }),
    );

    return app;
  };

  describe("requireRoles", () => {
    it("rejects with 403 when userRole is missing", async () => {
      const app = await buildTestApp();
      const res = await app.inject({
        method: "GET",
        url: "/test/roles",
      });

      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe("FORBIDDEN");
    });

    it("rejects with 403 when userRole is not in allowed list", async () => {
      const app = await buildTestApp();
      app.addHook("onRequest", async (req) => {
        req.userRole = Role.Viewer;
      });

      const res = await app.inject({
        method: "GET",
        url: "/test/roles",
      });

      expect(res.statusCode).toBe(403);
    });

    it("allows request when userRole is in allowed list", async () => {
      const app = await buildTestApp();
      app.addHook("onRequest", async (req) => {
        req.userRole = Role.Manager;
      });

      const res = await app.inject({
        method: "GET",
        url: "/test/roles",
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().success).toBe(true);
    });
  });

  describe("requirePermissions", () => {
    it("bypasses check for Role.Owner", async () => {
      const app = await buildTestApp();
      app.addHook("onRequest", async (req) => {
        req.userRole = Role.Owner;
        req.userPermissions = [];
      });

      const res = await app.inject({
        method: "GET",
        url: "/test/permissions",
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().success).toBe(true);
    });

    it("bypasses check for Role.Admin", async () => {
      const app = await buildTestApp();
      app.addHook("onRequest", async (req) => {
        req.userRole = Role.Admin;
        req.userPermissions = [];
      });

      const res = await app.inject({
        method: "GET",
        url: "/test/permissions",
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().success).toBe(true);
    });

    it("rejects with 403 for member without required permission", async () => {
      const app = await buildTestApp();
      app.addHook("onRequest", async (req) => {
        req.userRole = Role.Member;
        req.userPermissions = [Permission.READ_PROJECTS];
      });

      const res = await app.inject({
        method: "GET",
        url: "/test/permissions",
      });

      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe("FORBIDDEN");
    });

    it("allows member with required permission", async () => {
      const app = await buildTestApp();
      app.addHook("onRequest", async (req) => {
        req.userRole = Role.Member;
        req.userPermissions = [
          Permission.READ_PROJECTS,
          Permission.MANAGE_BUDGET,
        ];
      });

      const res = await app.inject({
        method: "GET",
        url: "/test/permissions",
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().success).toBe(true);
    });
  });

  describe("requireAnyPermission", () => {
    it("bypasses check for Role.Owner", async () => {
      const app = await buildTestApp();
      app.addHook("onRequest", async (req) => {
        req.userRole = Role.Owner;
      });

      const res = await app.inject({
        method: "GET",
        url: "/test/any-permission",
      });

      expect(res.statusCode).toBe(200);
    });

    it("rejects when user has none of the any permissions", async () => {
      const app = await buildTestApp();
      app.addHook("onRequest", async (req) => {
        req.userRole = Role.Member;
        req.userPermissions = [Permission.READ_PROJECTS];
      });

      const res = await app.inject({
        method: "GET",
        url: "/test/any-permission",
      });

      expect(res.statusCode).toBe(403);
    });

    it("allows when user has at least one of the permissions", async () => {
      const app = await buildTestApp();
      app.addHook("onRequest", async (req) => {
        req.userRole = Role.Member;
        req.userPermissions = [Permission.MANAGE_USERS];
      });

      const res = await app.inject({
        method: "GET",
        url: "/test/any-permission",
      });

      expect(res.statusCode).toBe(200);
    });
  });
});
