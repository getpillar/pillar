import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import {
  clientPortalApi,
  customerAuthApi,
  customerPortalApi,
} from "@/lib/api/portals.api";
import { api } from "@/lib/api/core";

vi.mock("@/lib/api/core", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
  },
}));

describe("Portals API Client", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("clientPortalApi", () => {
    it("calls client management endpoints without /api/v1 double prefix", async () => {
      (api.post as Mock).mockResolvedValue({
        data: { success: true, data: {} },
      });

      await clientPortalApi.enable("proj-1");
      expect(api.post).toHaveBeenCalledWith("/client/projects/proj-1/enable");

      await clientPortalApi.disable("proj-1");
      expect(api.post).toHaveBeenCalledWith("/client/projects/proj-1/disable");

      await clientPortalApi.regenerate("proj-1");
      expect(api.post).toHaveBeenCalledWith(
        "/client/projects/proj-1/regenerate",
      );
    });

    it("calls public client portal view endpoints with token and params", async () => {
      (api.get as Mock).mockResolvedValue({
        data: { success: true, data: {} },
      });
      const token = "a".repeat(64);

      await clientPortalApi.getOverview(token);
      expect(api.get).toHaveBeenCalledWith(`/client/view/${token}`);

      await clientPortalApi.getProgress(token);
      expect(api.get).toHaveBeenCalledWith(`/client/view/${token}/progress`);

      await clientPortalApi.getPhotos(token, {
        category: "progress",
        limit: 12,
      });
      expect(api.get).toHaveBeenCalledWith(`/client/view/${token}/photos`, {
        params: { category: "progress", limit: 12 },
      });

      await clientPortalApi.getTimeline(token);
      expect(api.get).toHaveBeenCalledWith(`/client/view/${token}/timeline`);

      await clientPortalApi.getUpdates(token, { limit: 10 });
      expect(api.get).toHaveBeenCalledWith(`/client/view/${token}/updates`, {
        params: { limit: 10 },
      });

      await clientPortalApi.getBudget(token);
      expect(api.get).toHaveBeenCalledWith(`/client/view/${token}/budget`);
    });
  });

  describe("customerAuthApi", () => {
    it("sends X-Tenant-ID header on login and register and targets /customer/auth/* cleanly", async () => {
      (api.post as Mock).mockResolvedValue({
        data: { success: true, data: {} },
      });
      (api.get as Mock).mockResolvedValue({
        data: { success: true, data: {} },
      });

      await customerAuthApi.login({
        tenantId: "tenant-1",
        email: "jane@example.com",
        password: "Password123!",
      });
      expect(api.post).toHaveBeenCalledWith(
        "/customer/auth/login",
        { email: "jane@example.com", password: "Password123!" },
        { headers: { "X-Tenant-ID": "tenant-1" } },
      );

      const registerInput = {
        tenantId: "tenant-1",
        email: "jane@example.com",
        password: "Password123!",
        firstName: "Jane",
        lastName: "Doe",
      };
      await customerAuthApi.register(registerInput);
      expect(api.post).toHaveBeenCalledWith(
        "/customer/auth/register",
        registerInput,
        { headers: { "X-Tenant-ID": "tenant-1" } },
      );

      await customerAuthApi.getMe();
      expect(api.get).toHaveBeenCalledWith("/customer/auth/me");
    });
  });

  describe("customerPortalApi", () => {
    it("calls dashboard, paginated tickets, ticket lifecycle, and warranty endpoints", async () => {
      (api.get as Mock).mockResolvedValue({
        data: { success: true, data: {} },
      });
      (api.post as Mock).mockResolvedValue({
        data: { success: true, data: {} },
      });
      (api.patch as Mock).mockResolvedValue({
        data: { success: true, data: {} },
      });

      await customerPortalApi.getDashboard();
      expect(api.get).toHaveBeenCalledWith("/customer/dashboard");

      await customerPortalApi.getTickets({
        page: 1,
        limit: 10,
        status: "open",
      });
      expect(api.get).toHaveBeenCalledWith("/customer/tickets", {
        params: { page: 1, limit: 10, status: "open" },
      });

      await customerPortalApi.getTicketById("ticket-1");
      expect(api.get).toHaveBeenCalledWith("/customer/tickets/ticket-1");

      await customerPortalApi.createTicket({
        subject: "HVAC",
        category: "hvac",
        message: "Noise in duct",
        priority: "medium",
      });
      expect(api.post).toHaveBeenCalledWith("/customer/tickets", {
        subject: "HVAC",
        category: "hvac",
        message: "Noise in duct",
        priority: "medium",
      });

      await customerPortalApi.replyTicket("ticket-1", {
        message: "Still ongoing",
      });
      expect(api.post).toHaveBeenCalledWith(
        "/customer/tickets/ticket-1/reply",
        {
          message: "Still ongoing",
        },
      );

      await customerPortalApi.closeTicket("ticket-1", { reason: "Fixed" });
      expect(api.patch).toHaveBeenCalledWith(
        "/customer/tickets/ticket-1/close",
        {
          reason: "Fixed",
        },
      );

      await customerPortalApi.getWarrantyClaims({ page: 2, limit: 5 });
      expect(api.get).toHaveBeenCalledWith("/customer/warranty-claims", {
        params: { page: 2, limit: 5 },
      });

      await customerPortalApi.getWarrantyClaimById("claim-1");
      expect(api.get).toHaveBeenCalledWith("/customer/warranty-claims/claim-1");

      await customerPortalApi.createWarrantyClaim({
        unitId: "11111111-1111-1111-1111-111111111111",
        title: "Pipe drip",
        description: "Under kitchen sink",
      });
      expect(api.post).toHaveBeenCalledWith("/customer/warranty-claims", {
        unitId: "11111111-1111-1111-1111-111111111111",
        title: "Pipe drip",
        description: "Under kitchen sink",
      });
    });
  });
});
