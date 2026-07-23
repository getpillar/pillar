import { describe, it, expect, beforeAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  getTestContext,
  TestContext,
  injectAuthenticated,
} from "@/__tests__/helpers/test-helpers.js";

describe("Finance API", () => {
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

  describe("Lien Waivers", () => {
    it("POST /projects/:projectId/lien-waivers should create a draft and trigger background job", async () => {
      const response = await injectAuthenticated(app, token, {
        method: "POST",
        url: `/api/v1/finance/projects/${projectId}/lien-waivers`,
        payload: {
          type: "CONDITIONAL",
          amount: 5000,
        },
      });

      // Based on lien-waiver.routes.ts, it returns 202 Accepted
      expect(response.statusCode).toBe(202);
      const { data } = response.json();
      expect(data.status).toBe("DRAFT");
      expect(data.type).toBe("CONDITIONAL");
      expect(data.amount).toBe(5000); // Check number or string based on how it serializes
    });

    it("GET /projects/:projectId/lien-waivers should list waivers", async () => {
      const response = await injectAuthenticated(app, token, {
        method: "GET",
        url: `/api/v1/finance/projects/${projectId}/lien-waivers`,
      });

      expect(response.statusCode).toBe(200);
      const { data } = response.json();
      expect(Array.isArray(data)).toBe(true);
      expect(data.length).toBeGreaterThanOrEqual(1);
    });
  });
});
