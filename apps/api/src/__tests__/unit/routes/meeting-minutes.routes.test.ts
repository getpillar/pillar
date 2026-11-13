/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { meetingMinutesRoutes } from "@/modules/projects/routes/meeting-minutes.routes.js";
import * as MeetingMinutesService from "@/modules/projects/services/meeting-minutes.service.js";
import { verifyUserProjectAccess } from "@/plugins/rbac.plugin.js";

vi.mock("@/modules/projects/services/meeting-minutes.service.js", () => ({
  getMeetings: vi.fn(),
  getMeetingById: vi.fn(),
  createMeeting: vi.fn(),
  updateMeeting: vi.fn(),
  deleteMeeting: vi.fn(),
  publishMeeting: vi.fn(),
  addActionItem: vi.fn(),
  updateActionItem: vi.fn(),
  deleteActionItem: vi.fn(),
}));

vi.mock("@/plugins/rbac.plugin.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/plugins/rbac.plugin.js")>();
  return {
    ...actual,
    requireProjectAccess: () => async () => {},
    verifyUserProjectAccess: vi.fn().mockResolvedValue(true),
  };
});

describe("Meeting Minutes Routes — OpenAPI, Zod, RBAC, Idempotency & Headers", () => {
  let app: any;
  let currentRole: Role | undefined;

  const tenantId = "11111111-1111-1111-1111-111111111111";
  const userId = "22222222-2222-2222-2222-222222222222";
  const projectId = "33333333-3333-3333-3333-333333333333";
  const meetingId = "44444444-4444-4444-4444-444444444444";
  const actionId = "55555555-5555-5555-5555-555555555555";

  beforeEach(async () => {
    vi.clearAllMocks();
    currentRole = Role.Manager;
    vi.mocked(verifyUserProjectAccess).mockResolvedValue(true);
    vi.mocked(MeetingMinutesService.getMeetingById).mockResolvedValue({
      data: { id: meetingId, projectId } as any,
    });

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(errorHandler);
    app.decorate(
      "requireIdempotency",
      vi.fn(async () => {}),
    );
    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);
    app.decorateRequest("userPermissions", undefined);

    app.addHook("onRequest", async (req: any) => {
      req.tenantId = tenantId;
      req.userId = userId;
      req.userRole = currentRole;
      req.userPermissions = [];
    });

    await app.register(meetingMinutesRoutes, { prefix: "/meetings" });
    await app.ready();
  });

  it("lists meetings with pagination headers on GET /meetings/projects/:projectId", async () => {
    vi.mocked(MeetingMinutesService.getMeetings).mockResolvedValueOnce({
      data: {
        items: [{ id: meetingId, title: "OAC Meeting #1" }] as any,
        meta: { total: 5, page: 1, limit: 10, totalPages: 1 },
      },
    });

    const res = await app.inject({
      method: "GET",
      url: `/meetings/projects/${projectId}?page=1&limit=10`,
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["x-total-count"]).toBe("5");
    expect(res.headers["x-page"]).toBe("1");
    expect(res.headers["x-limit"]).toBe("10");
    expect(res.headers["x-total-pages"]).toBe("1");
  });

  it("creates meeting on POST /meetings verifying project access", async () => {
    vi.mocked(MeetingMinutesService.createMeeting).mockResolvedValueOnce({
      data: { id: meetingId, title: "Weekly Safety" } as any,
    });

    const res = await app.inject({
      method: "POST",
      url: "/meetings",
      payload: {
        projectId,
        title: "Weekly Safety",
        meetingType: "safety",
        date: "2026-11-13T00:00:00.000Z",
      },
    });

    expect(res.statusCode).toBe(201);
    expect(verifyUserProjectAccess).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      projectId,
    );
  });

  it("handles publish meeting on POST /meetings/:id/publish with idempotency and 400 INVALID_STATE", async () => {
    vi.mocked(MeetingMinutesService.publishMeeting).mockResolvedValueOnce({
      error: "INVALID_STATE",
      message: "Meeting is already published",
    });

    const res = await app.inject({
      method: "POST",
      url: `/meetings/${meetingId}/publish`,
    });

    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("INVALID_STATE");
  });

  it("restricts DELETE /meetings/:id to Owner/Admin", async () => {
    currentRole = Role.Viewer;
    const forbiddenRes = await app.inject({
      method: "DELETE",
      url: `/meetings/${meetingId}`,
    });
    expect(forbiddenRes.statusCode).toBe(403);

    currentRole = Role.Admin;
    vi.mocked(MeetingMinutesService.deleteMeeting).mockResolvedValueOnce({
      data: { id: meetingId },
    } as any);

    const allowedRes = await app.inject({
      method: "DELETE",
      url: `/meetings/${meetingId}`,
    });
    expect(allowedRes.statusCode).toBe(204);
  });

  it("handles action item routes with UUID validation", async () => {
    const invalidRes = await app.inject({
      method: "DELETE",
      url: `/meetings/${meetingId}/actions/not-a-uuid`,
    });
    expect(invalidRes.statusCode).toBe(400);

    currentRole = Role.Admin;
    vi.mocked(MeetingMinutesService.deleteActionItem).mockResolvedValueOnce({
      data: { id: actionId },
    } as any);

    const validRes = await app.inject({
      method: "DELETE",
      url: `/meetings/${meetingId}/actions/${actionId}`,
    });
    expect(validRes.statusCode).toBe(204);
  });
});
