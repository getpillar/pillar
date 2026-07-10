import { vi, afterAll } from "vitest";
import { prisma } from "@pillar/database";

// Populate required environment variables for CI pipelines where .env is missing
process.env.NODE_ENV = "test";
process.env.JWT_SECRET =
  process.env.JWT_SECRET || "test-jwt-secret-do-not-use-in-production";
process.env.ENCRYPTION_KEY =
  process.env.ENCRYPTION_KEY ||
  "0000000000000000000000000000000000000000000000000000000000000000";

if (process.env.DATABASE_URL && !process.env.DATABASE_URL.includes("test")) {
  console.warn(
    "⚠️  Tests are running against a non-test database. Set DATABASE_URL to a test database.",
  );
}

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
    defineCommand = vi.fn().mockImplementation((name) => {
      // @ts-expect-error Mocking dynamic method assignment
      // eslint-disable-next-line security/detect-object-injection
      this[name] = vi.fn().mockResolvedValue([0, 0]);
    });
    duplicate() {
      return this;
    }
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

afterAll(async () => {
  await prisma.$disconnect();
});
