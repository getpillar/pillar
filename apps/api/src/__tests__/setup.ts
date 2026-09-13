import { vi } from "vitest";

// Populate required environment variables for CI pipelines where .env is missing
process.env.NODE_ENV = "test";
process.env.JWT_SECRET =
  process.env.JWT_SECRET || "test-jwt-secret-do-not-use-in-production";
process.env.COOKIE_SECRET =
  process.env.COOKIE_SECRET ||
  "test-cookie-secret-do-not-use-in-production-min-32-chars";
process.env.ENCRYPTION_KEY =
  process.env.ENCRYPTION_KEY ||
  "0000000000000000000000000000000000000000000000000000000000000000";

if (process.env.DATABASE_URL && !process.env.DATABASE_URL.includes("test")) {
  console.warn(
    "Tests are running against a non-test database. Set DATABASE_URL to a test database.",
  );
}

// Mock ioredis to prevent actual connections during tests
vi.mock("ioredis", () => {
  class RedisMock {
    on = vi.fn();
    status = "ready";
    connect = vi.fn().mockResolvedValue(undefined);
    disconnect = vi.fn();
    get = vi.fn().mockResolvedValue(null);
    set = vi.fn().mockResolvedValue("OK");
    del = vi.fn().mockImplementation(async (key: string) => {
      // @ts-expect-error Mock store
      if (this._store) this._store.delete(key);
      return 1;
    });
    incr = vi.fn().mockImplementation(async (key: string) => {
      // @ts-expect-error Mock store
      this._store = this._store || new Map<string, number>();
      // @ts-expect-error Mock store
      const current = (this._store.get(key) || 0) + 1;
      // @ts-expect-error Mock store
      this._store.set(key, current);
      return current;
    });
    pexpire = vi.fn().mockResolvedValue(1);
    expire = vi.fn().mockResolvedValue(1);
    smembers = vi.fn().mockResolvedValue([]);
    sadd = vi.fn().mockResolvedValue(1);
    srem = vi.fn().mockResolvedValue(1);
    pipeline = vi.fn().mockImplementation(() => ({
      set: vi.fn().mockReturnThis(),
      del: vi.fn().mockReturnThis(),
      sadd: vi.fn().mockReturnThis(),
      srem: vi.fn().mockReturnThis(),
      expire: vi.fn().mockReturnThis(),
      pexpire: vi.fn().mockReturnThis(),
      exec: vi.fn().mockResolvedValue([]),
    }));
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
