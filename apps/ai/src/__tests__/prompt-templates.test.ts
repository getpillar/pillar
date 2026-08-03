import { describe, it, expect } from "vitest";
import {
  pruneEventPayload,
  buildAnalysisPrompt,
} from "../domain/prompt-templates.js";

describe("Prompt Templates Utility", () => {
  it("should strip internal database metadata keys from event payloads", () => {
    const rawPayload = {
      id: "task_123",
      title: "Poured Foundation",
      tenantId: "tenant_abc",
      createdById: "user_999",
      createdAt: "2026-08-01T00:00:00Z",
      updatedAt: "2026-08-01T00:00:00Z",
      deletedAt: null,
      secret: "sensitive_data",
      status: "delayed",
      estimatedCost: 50000,
    };

    const pruned = pruneEventPayload(rawPayload);

    expect(pruned).toEqual({
      id: "task_123",
      title: "Poured Foundation",
      status: "delayed",
      estimatedCost: 50000,
    });

    expect(pruned).not.toHaveProperty("tenantId");
    expect(pruned).not.toHaveProperty("createdById");
    expect(pruned).not.toHaveProperty("createdAt");
    expect(pruned).not.toHaveProperty("updatedAt");
    expect(pruned).not.toHaveProperty("deletedAt");
    expect(pruned).not.toHaveProperty("secret");
  });

  it("should construct well-formed analysis prompt with pruned payload", () => {
    const payload = {
      title: "Concrete Delivery Delay",
      tenantId: "tenant_secret",
      status: "delayed",
    };

    const prompt = buildAnalysisPrompt(
      "TASK_DELAYED",
      "evt_1001",
      payload,
      "tenant_1",
      "project_99",
    );

    expect(prompt).toContain("Event: TASK_DELAYED (ID: evt_1001)");
    expect(prompt).toContain("Tenant: tenant_1");
    expect(prompt).toContain("Project: project_99");
    expect(prompt).toContain("Concrete Delivery Delay");
    expect(prompt).not.toContain("tenant_secret"); // Pruned metadata key
  });
});
