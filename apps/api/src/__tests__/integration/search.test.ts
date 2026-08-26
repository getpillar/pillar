import { describe, it, expect, beforeAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  getTestContext,
  TestContext,
  injectAuthenticated,
} from "@/__tests__/helpers/test-helpers.js";
import { prisma } from "@pillar/database";

describe("Global Search API Integration Suite", () => {
  let ctx: TestContext;
  let app: FastifyInstance;
  let token: string;
  let projectId: string;
  let tenantId: string;

  beforeAll(async () => {
    ctx = await getTestContext();
    app = ctx.app;
    token = ctx.token;
    projectId = ctx.projectId;
    tenantId = ctx.tenantId;

    // Get an existing user for foreign key relations
    const user = await prisma.user.findFirst({
      where: { memberships: { some: { tenantId } } },
    });
    const userId =
      user?.id || (await prisma.user.findFirst())?.id || "user-placeholder";

    // Seed test entities for search testing
    await prisma.rFI.create({
      data: {
        tenantId,
        projectId,
        rfiNumber: "RFI-SEARCH-901",
        subject: "Structural steel beam deflection query",
        question: "Clarify deflection tolerance at grid line C4",
        status: "open",
        priority: "high",
        dateRequired: new Date(),
        createdBy: userId,
      },
    });

    await prisma.subcontractor.create({
      data: {
        tenantId,
        companyName: "Apex Steel Fabricators LLC",
        contactName: "Marcus Vance",
        trade: "Steel Framing",
        email: `apex.steel.${Date.now()}@example.com`,
      },
    });

    await prisma.vendor.create({
      data: {
        tenantId,
        companyName: "Titanium Concrete Supplies",
        contactName: "Sarah Connor",
        category: "Concrete",
        email: `titanium.concrete.${Date.now()}@example.com`,
      },
    });
  });

  describe("GET /api/v1/search", () => {
    it("should reject request with missing q query parameter", async () => {
      const response = await injectAuthenticated(app, token, {
        method: "GET",
        url: "/api/v1/search",
      });

      expect(response.statusCode).toBe(400);
    });

    it("should return matches across multiple entity types for keyword 'steel'", async () => {
      const response = await injectAuthenticated(app, token, {
        method: "GET",
        url: "/api/v1/search?q=steel",
      });

      expect(response.statusCode).toBe(200);
      const { data } = response.json();
      expect(data).toHaveProperty("results");
      expect(data).toHaveProperty("flatResults");
      expect(data.total).toBeGreaterThanOrEqual(2);

      // Verify RFI was found
      const rfis = data.results.rfis;
      expect(Array.isArray(rfis)).toBe(true);
      expect(
        rfis.some((r: { title: string }) =>
          r.title.includes("Structural steel"),
        ),
      ).toBe(true);

      // Verify Subcontractor was found
      const subs = data.results.subcontractors;
      expect(Array.isArray(subs)).toBe(true);
      expect(
        subs.some((s: { title: string }) => s.title.includes("Apex Steel")),
      ).toBe(true);
    });

    it("should filter results by entity type when type param is specified", async () => {
      const response = await injectAuthenticated(app, token, {
        method: "GET",
        url: "/api/v1/search?q=steel&type=rfi",
      });

      expect(response.statusCode).toBe(200);
      const { data } = response.json();
      expect(data.results.rfis.length).toBeGreaterThan(0);
      expect(data.results.subcontractors.length).toBe(0);
      expect(data.results.projects.length).toBe(0);
    });

    it("should find vendor by category or company name", async () => {
      const response = await injectAuthenticated(app, token, {
        method: "GET",
        url: "/api/v1/search?q=Titanium",
      });

      expect(response.statusCode).toBe(200);
      const { data } = response.json();
      const vendors = data.results.vendors;
      expect(
        vendors.some((v: { title: string }) => v.title.includes("Titanium")),
      ).toBe(true);
    });

    it("should respect limit parameter", async () => {
      const response = await injectAuthenticated(app, token, {
        method: "GET",
        url: "/api/v1/search?q=steel&limit=1",
      });

      expect(response.statusCode).toBe(200);
      const { data } = response.json();
      expect(data.results.rfis.length).toBeLessThanOrEqual(1);
    });
  });
});
