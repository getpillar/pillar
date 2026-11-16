/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { searchRoutes } from "@/modules/search/routes/search.routes.js";
import { searchService } from "@/modules/search/services/search.service.js";

vi.mock("@/modules/search/services/search.service.js", () => ({
  searchService: {
    globalSearch: vi.fn(),
  },
}));

describe("Search Routes Unit Test Suite (/api/v1/search)", () => {
  const mockTenantId = "11111111-1111-1111-1111-111111111111";
  const mockUserId = "22222222-2222-2222-2222-222222222222";

  let app: any;
  let currentRole: Role | undefined;
  let hasTenant: boolean;
  let hasUser: boolean;

  beforeEach(async () => {
    vi.clearAllMocks();
    currentRole = Role.Admin;
    hasTenant = true;
    hasUser = true;

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(errorHandler);

    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);
    app.decorateRequest("userPermissions", undefined);

    app.addHook("onRequest", async (req: any) => {
      req.tenantId = hasTenant ? mockTenantId : undefined;
      req.userId = hasUser ? mockUserId : undefined;
      req.userRole = currentRole;
      req.userPermissions = [];
    });

    await app.register(searchRoutes, { prefix: "/search" });
    await app.ready();
  });

  describe("GET /search - Query Execution & Parameter Handling", () => {
    it("returns 200 with search results for a valid search query", async () => {
      const mockResult = {
        results: [
          {
            id: "rfi-101",
            type: "rfi",
            title: "Foundation Reinforcement RFI",
            subtitle: "Spec 03-3000 Concrete",
            snippet: "Clarification on rebar overlap for footing F1",
            url: "/projects/p-1/rfis/rfi-101",
            metadata: { rfiNumber: 101, status: "open" },
            score: 0.95,
          },
        ],
        totalResults: 1,
        query: "reinforcement",
        durationMs: 14,
      };

      vi.mocked(searchService.globalSearch).mockResolvedValueOnce(
        mockResult as any,
      );

      const response = await app.inject({
        method: "GET",
        url: "/search?q=reinforcement",
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: mockResult });
      expect(searchService.globalSearch).toHaveBeenCalledWith(
        "reinforcement",
        mockTenantId,
        {
          type: "all",
          limit: 8,
          userId: mockUserId,
          userRole: Role.Admin,
        },
      );
    });

    it("passes entity type filter and custom limit to searchService", async () => {
      const mockResult = {
        results: [],
        totalResults: 0,
        query: "beam",
        durationMs: 8,
      };

      vi.mocked(searchService.globalSearch).mockResolvedValueOnce(
        mockResult as any,
      );

      const response = await app.inject({
        method: "GET",
        url: "/search?q=beam&type=project&limit=25",
      });

      expect(response.statusCode).toBe(200);
      expect(searchService.globalSearch).toHaveBeenCalledWith(
        "beam",
        mockTenantId,
        {
          type: "project",
          limit: 25,
          userId: mockUserId,
          userRole: Role.Admin,
        },
      );
    });

    it("allows all supported entity types", async () => {
      const supportedTypes = [
        "project",
        "task",
        "user",
        "rfi",
        "submittal",
        "document",
        "change_order",
        "purchase_order",
        "vendor",
        "subcontractor",
        "equipment",
        "daily_report",
      ];

      for (const entityType of supportedTypes) {
        vi.mocked(searchService.globalSearch).mockResolvedValueOnce({
          results: [],
          totalResults: 0,
          query: "test",
          durationMs: 2,
        } as any);

        const response = await app.inject({
          method: "GET",
          url: `/search?q=test&type=${entityType}`,
        });

        expect(response.statusCode).toBe(200);
        expect(searchService.globalSearch).toHaveBeenLastCalledWith(
          "test",
          mockTenantId,
          expect.objectContaining({ type: entityType }),
        );
      }
    });
  });

  describe("Validation & Error Handling", () => {
    it("rejects request without query parameter 'q' with 400 Bad Request", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/search",
      });

      expect(response.statusCode).toBe(400);
      expect(searchService.globalSearch).not.toHaveBeenCalled();
    });

    it("rejects request with empty 'q' with 400 Bad Request", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/search?q=",
      });

      expect(response.statusCode).toBe(400);
      expect(searchService.globalSearch).not.toHaveBeenCalled();
    });

    it("rejects invalid entity type with 400 Bad Request", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/search?q=test&type=invalid_entity",
      });

      expect(response.statusCode).toBe(400);
      expect(searchService.globalSearch).not.toHaveBeenCalled();
    });

    it("rejects limit less than 1 with 400 Bad Request", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/search?q=test&limit=0",
      });

      expect(response.statusCode).toBe(400);
      expect(searchService.globalSearch).not.toHaveBeenCalled();
    });

    it("rejects limit greater than 50 with 400 Bad Request", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/search?q=test&limit=51",
      });

      expect(response.statusCode).toBe(400);
      expect(searchService.globalSearch).not.toHaveBeenCalled();
    });
  });

  describe("Tenant & User Guard Enforcement", () => {
    it("rejects request without tenant context with 400 Bad Request", async () => {
      hasTenant = false;

      const response = await app.inject({
        method: "GET",
        url: "/search?q=concrete",
      });

      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual(
        expect.objectContaining({
          success: false,
          error: expect.objectContaining({
            code: "NO_TENANT",
          }),
        }),
      );
      expect(searchService.globalSearch).not.toHaveBeenCalled();
    });

    it("rejects request without user context with 401 Unauthorized", async () => {
      hasUser = false;

      const response = await app.inject({
        method: "GET",
        url: "/search?q=concrete",
      });

      expect(response.statusCode).toBe(401);
      expect(response.json()).toEqual(
        expect.objectContaining({
          success: false,
          error: expect.objectContaining({
            code: "UNAUTHORIZED",
          }),
        }),
      );
      expect(searchService.globalSearch).not.toHaveBeenCalled();
    });
  });
});
