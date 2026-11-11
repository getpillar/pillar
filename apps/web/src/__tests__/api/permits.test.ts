import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { permitsApi } from "@/lib/api/permits.api";
import { api } from "@/lib/api/core";

vi.mock("@/lib/api/core", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

describe("Permits API Client", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("fetches paginated permits for a project with filter params", async () => {
    const mockPayload = {
      success: true,
      data: [
        { id: "perm-1", permitType: "Building Permit", status: "pending" },
      ],
      pagination: { total: 1, page: 1, limit: 20, totalPages: 1 },
    };
    (api.get as Mock).mockResolvedValue({ data: mockPayload });

    const params = {
      page: 1,
      limit: 20,
      status: "pending" as const,
      search: "Building",
    };
    const res = await permitsApi.listByProject("proj-1", params);

    expect(api.get).toHaveBeenCalledWith("/permits/projects/proj-1", {
      params,
    });
    expect(res.data).toEqual(mockPayload);
  });

  it("fetches single permit by id", async () => {
    (api.get as Mock).mockResolvedValue({
      data: { success: true, data: { id: "perm-1" } },
    });

    await permitsApi.getById("perm-1");

    expect(api.get).toHaveBeenCalledWith("/permits/perm-1");
  });

  it("creates, updates, submits, approves, and deletes permits", async () => {
    (api.post as Mock).mockResolvedValue({
      data: { success: true, data: { id: "perm-1" } },
    });
    (api.patch as Mock).mockResolvedValue({
      data: { success: true, data: { id: "perm-1" } },
    });
    (api.delete as Mock).mockResolvedValue({ data: null });

    await permitsApi.create({
      projectId: "11111111-1111-1111-1111-111111111111",
      permitType: "Electrical",
    });
    expect(api.post).toHaveBeenCalledWith("/permits", {
      projectId: "11111111-1111-1111-1111-111111111111",
      permitType: "Electrical",
    });

    await permitsApi.update("perm-1", { notes: "Updated" });
    expect(api.patch).toHaveBeenCalledWith("/permits/perm-1", {
      notes: "Updated",
    });

    await permitsApi.submit("perm-1");
    expect(api.post).toHaveBeenCalledWith("/permits/perm-1/submit");

    await permitsApi.approve("perm-1", { permitNumber: "EL-100" });
    expect(api.post).toHaveBeenCalledWith("/permits/perm-1/approve", {
      permitNumber: "EL-100",
    });

    await permitsApi.approve("perm-1");
    expect(api.post).toHaveBeenCalledWith("/permits/perm-1/approve", {});

    await permitsApi.delete("perm-1");
    expect(api.delete).toHaveBeenCalledWith("/permits/perm-1");
  });

  it("fetches expiring permits with query parameters", async () => {
    (api.get as Mock).mockResolvedValue({
      data: {
        success: true,
        data: [],
        pagination: { total: 0, page: 1, limit: 50, totalPages: 0 },
      },
    });

    const params = { days: 30, page: 1, limit: 10 };
    await permitsApi.getExpiring(params);

    expect(api.get).toHaveBeenCalledWith("/permits/expiring", { params });
  });
});
