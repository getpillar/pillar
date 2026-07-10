import { describe, it, expect, vi, type Mock } from "vitest";
import { authApi } from "../../lib/api/auth.api"; // Adjust based on your actual path
import { api } from "../../lib/api/core";

// Mock the core API client
vi.mock("../../lib/api/core", () => {
  return {
    api: {
      post: vi.fn(),
    },
  };
});

describe("Auth API Client", () => {
  it("should call login endpoint", async () => {
    const mockResponse = {
      data: { data: { user: { id: "1" }, tokens: { accessToken: "abc" } } },
    };
    (api.post as Mock).mockResolvedValue(mockResponse);

    const result = await authApi.login("test@example.com", "password");

    expect(api.post).toHaveBeenCalledWith("/auth/login", {
      email: "test@example.com",
      password: "password",
    });

    expect(result.data.data).toEqual(mockResponse.data.data);
  });

  it("should call register endpoint", async () => {
    const mockResponse = { data: { data: { user: { id: "1" } } } };
    (api.post as Mock).mockResolvedValue(mockResponse);

    const data = {
      email: "test@example.com",
      password: "password",
      name: "Test",
      tenantName: "Acme",
    };

    await authApi.register(data);

    expect(api.post).toHaveBeenCalledWith("/auth/register", data);
  });
});
