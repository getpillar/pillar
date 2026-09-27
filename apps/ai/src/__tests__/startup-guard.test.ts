import { describe, it, expect } from "vitest";
import {
  shouldStartPillarAIServer,
  shouldStartPillarAIWorker,
} from "../common/startup-guard.js";

describe("AI Service Startup Guards", () => {
  it("shouldStartPillarAIServer returns false when enabled is false", () => {
    const shouldStart = shouldStartPillarAIServer(false);
    expect(shouldStart).toBe(false);
  });

  it("shouldStartPillarAIServer returns true when enabled is true", () => {
    const shouldStart = shouldStartPillarAIServer(true);
    expect(shouldStart).toBe(true);
  });

  it("shouldStartPillarAIWorker returns false when enabled is false", () => {
    const shouldStart = shouldStartPillarAIWorker(false);
    expect(shouldStart).toBe(false);
  });

  it("shouldStartPillarAIWorker returns true when enabled is true", () => {
    const shouldStart = shouldStartPillarAIWorker(true);
    expect(shouldStart).toBe(true);
  });
});
