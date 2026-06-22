import { vi } from "vitest";

// Mock ioredis to prevent actual connections during tests
vi.mock("ioredis", () => {
  class RedisMock {
    on = vi.fn();
    status = "ready";
    connect = vi.fn().mockResolvedValue(undefined);
    disconnect = vi.fn();
    get = vi.fn();
    set = vi.fn();
    del = vi.fn();
    quit = vi.fn();
    duplicate() { return this; }
  }
  return { Redis: RedisMock, default: RedisMock };
});

// Mock BullMQ to prevent it from using Redis and executing background jobs
vi.mock("bullmq", () => {
  class QueueMock {
    add = vi.fn().mockResolvedValue({ id: "mock-job-id" });
    close = vi.fn().mockResolvedValue(undefined);
    on = vi.fn();
  }
  
  class WorkerMock {
    on = vi.fn();
    close = vi.fn().mockResolvedValue(undefined);
  }
  
  return { Queue: QueueMock, Worker: WorkerMock };
});
