import { describe, it, expect, beforeAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  getTestContext,
  TestContext,
  injectAuthenticated,
} from "@/__tests__/helpers/test-helpers.js";

describe("Procurement API", () => {
  let ctx: TestContext;
  let app: FastifyInstance;
  let token: string;
  let projectId: string;

  beforeAll(async () => {
    ctx = await getTestContext();
    app = ctx.app;
    token = ctx.token;
    projectId = ctx.projectId;
  });

  describe("Purchase Orders", () => {
    it("POST /purchase-orders should create a PO", async () => {
      const response = await injectAuthenticated(app, token, {
        method: "POST",
        url: `/api/v1/purchase-orders`,
        payload: {
          projectId,
          title: "Framing Lumber Package",
          description: "Lumber Order",
          vendorName: "Pacific Timber Co",
          items: [
            {
              description: "2x4 Kiln-Dried Studs",
              category: "materials",
              quantity: 500,
              unit: "EA",
              unitCost: 30,
            },
          ],
        },
      });

      expect(response.statusCode).toBe(201);
      const { data } = response.json();
      expect(data.title).toBe("Framing Lumber Package");
      expect(data.description).toBe("Lumber Order");
      expect(data.status).toBe("draft");
      expect(Number(data.subtotal)).toBe(15000);
    });
  });
});
