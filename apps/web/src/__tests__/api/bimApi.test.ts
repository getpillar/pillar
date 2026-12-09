import { describe, it, expect, vi, type Mock } from "vitest";
import { bimApi } from "@/lib/api/bim.api";
import { api } from "@/lib/api/core";
import type {
  CreateBimModelPayload,
  CreateBimClashPayload,
} from "@pillar/shared";

vi.mock("@/lib/api/core", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

describe("BIM API Client (URL Prefix, Upload, Clash & Binary Fetch)", () => {
  const projectId = "11111111-1111-1111-1111-111111111111";
  const modelId = "22222222-2222-2222-2222-222222222222";
  const clashId = "33333333-3333-3333-3333-333333333333";

  it("fetches project bim models with /bim prefix and unwraps data envelope", async () => {
    const mockModels = [
      {
        id: modelId,
        name: "Building A",
        projectId,
        fileUrl: "https://example.com/a.glb",
        version: 1,
      },
    ];
    (api.get as Mock).mockResolvedValue({
      data: { success: true, data: mockModels },
    });

    const result = await bimApi.getBimModels(projectId);

    expect(api.get).toHaveBeenCalledWith(
      `/bim/projects/${projectId}/bim-models`,
    );
    expect(result).toEqual(mockModels);
  });

  it("fetches single bim model with /bim prefix and unwraps data envelope", async () => {
    const mockModel = {
      id: modelId,
      name: "Building A",
      projectId,
      fileUrl: "https://example.com/a.glb",
      version: 1,
      clashes: [],
    };
    (api.get as Mock).mockResolvedValue({
      data: { success: true, data: mockModel },
    });

    const result = await bimApi.getBimModel(modelId);

    expect(api.get).toHaveBeenCalledWith(`/bim/bim-models/${modelId}`);
    expect(result).toEqual(mockModel);
  });

  it("creates bim model with /bim prefix and payload", async () => {
    const payload: CreateBimModelPayload = {
      name: "New Model",
      fileUrl: "https://example.com/new.glb",
      version: 1,
    };
    const createdModel = {
      id: "33333333-3333-3333-3333-333333333333",
      ...payload,
      projectId,
    };
    (api.post as Mock).mockResolvedValue({
      data: { success: true, data: createdModel },
    });

    const result = await bimApi.createBimModel(projectId, payload);

    expect(api.post).toHaveBeenCalledWith(
      `/bim/projects/${projectId}/bim-models`,
      payload,
    );
    expect(result).toEqual(createdModel);
  });

  it("uploads multipart bim model file to /upload endpoint", async () => {
    const formData = new FormData();
    formData.append("name", "Uploaded Tower");
    const uploadedModel = {
      id: modelId,
      name: "Uploaded Tower",
      projectId,
      fileUrl: "/api/v1/storage/local/signed.glb",
      version: 1,
    };
    (api.post as Mock).mockResolvedValue({
      data: { success: true, data: uploadedModel },
    });

    const result = await bimApi.uploadBimModel(projectId, formData);

    expect(api.post).toHaveBeenCalledWith(
      `/bim/projects/${projectId}/bim-models/upload`,
      formData,
      { headers: { "Content-Type": "multipart/form-data" } },
    );
    expect(result).toEqual(uploadedModel);
  });

  it("fetches binary model buffer via /download endpoint", async () => {
    const buf = new ArrayBuffer(16);
    (api.get as Mock).mockResolvedValue({ data: buf });

    const result = await bimApi.fetchModelBinary(modelId);

    expect(api.get).toHaveBeenCalledWith(
      `/bim/bim-models/${modelId}/download`,
      {
        responseType: "arraybuffer",
      },
    );
    expect(result).toBe(buf);
  });

  it("creates and updates bim clashes via /clashes endpoints", async () => {
    const payload: CreateBimClashPayload = {
      title: "Pipe collision",
      description: "HVAC duct collides with water main",
      status: "open",
      x: 1,
      y: 2,
      z: 3,
    };
    const createdClash = { id: clashId, bimModelId: modelId, ...payload };
    (api.post as Mock).mockResolvedValue({
      data: { success: true, data: createdClash },
    });

    const result = await bimApi.createClash(modelId, payload);

    expect(api.post).toHaveBeenCalledWith(
      `/bim/bim-models/${modelId}/clashes`,
      payload,
    );
    expect(result).toEqual(createdClash);

    const updatedClash = { ...createdClash, status: "resolved" };
    (api.patch as Mock).mockResolvedValue({
      data: { success: true, data: updatedClash },
    });

    const patched = await bimApi.updateClash(modelId, clashId, {
      status: "resolved",
    });

    expect(api.patch).toHaveBeenCalledWith(
      `/bim/bim-models/${modelId}/clashes/${clashId}`,
      { status: "resolved" },
    );
    expect(patched).toEqual(updatedClash);
  });
});
