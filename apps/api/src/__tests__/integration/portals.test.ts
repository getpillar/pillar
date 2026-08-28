import { describe, it, expect, beforeAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  getTestContext,
  TestContext,
  injectAuthenticated,
  createAuthenticatedUser,
  seedProject,
} from "@/__tests__/helpers/test-helpers.js";

describe("Client & Customer Portals API Integration Suite", () => {
  let ctx: TestContext;
  let app: FastifyInstance;
  let token: string;
  let projectId: string;

  let otherToken: string;
  let otherProjectId: string;

  let clientAccessToken: string;

  beforeAll(async () => {
    ctx = await getTestContext();
    app = ctx.app;
    token = ctx.token;
    projectId = ctx.projectId;

    const otherUser = await createAuthenticatedUser(app);
    otherToken = otherUser.accessToken;
    const otherProj = await seedProject(app, otherToken);
    otherProjectId = otherProj.id;
  });

  it("POST /api/v1/client/projects/:projectId/enable should enable public client portal access and generate token", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: `/api/v1/client/projects/${projectId}/enable`,
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data.clientAccessEnabled).toBe(true);
    expect(data.clientAccessToken).toBeDefined();

    clientAccessToken = data.clientAccessToken;
  });

  it("GET /api/v1/client/view/:token should return project overview without requiring Bearer auth", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/client/view/${clientAccessToken}`,
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data.project).toBeDefined();
    expect(data.project.id).toBe(projectId);
    expect(data.metrics).toBeDefined();
  });

  it("GET /api/v1/client/view/:token/progress should return progress metrics", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/client/view/${clientAccessToken}/progress`,
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data).toHaveProperty("totalTasks");
    expect(data).toHaveProperty("completedTasks");
  });

  it("GET /api/v1/client/view/:token with invalid token should return 404", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/client/view/invalid-secret-token",
    });

    expect(response.statusCode).toBe(404);
  });

  it("POST /api/v1/client/projects/:projectId/disable should revoke client portal access", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: `/api/v1/client/projects/${projectId}/disable`,
    });

    expect(response.statusCode).toBe(200);

    // Old token should no longer work
    const viewResponse = await app.inject({
      method: "GET",
      url: `/api/v1/client/view/${clientAccessToken}`,
    });
    expect(viewResponse.statusCode).toBe(404);
  });

  it("should enforce tenant isolation (cross-tenant enable requires valid tenant project)", async () => {
    const response = await injectAuthenticated(app, otherToken, {
      method: "POST",
      url: `/api/v1/client/projects/${projectId}/enable`,
    });

    expect(response.statusCode).toBe(404);

    // Ensure enabling client access on other project generates isolated token
    const otherEnableResp = await injectAuthenticated(app, otherToken, {
      method: "POST",
      url: `/api/v1/client/projects/${otherProjectId}/enable`,
    });
    expect(otherEnableResp.statusCode).toBe(200);
    expect(otherEnableResp.json().data.clientAccessToken).not.toBe(
      clientAccessToken,
    );
  });
});
