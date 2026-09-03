import { FastifyInstance, InjectOptions } from "fastify";
import { buildApp } from "@/app.js";
import { prisma } from "@pillar/database";

export async function createTestApp() {
  const app = (await buildApp()) as unknown as FastifyInstance;
  await app.ready();

  const cleanup = async () => {
    await app.close();
  };

  return { app, cleanup };
}

export interface TestContext {
  app: FastifyInstance;
  token: string;
  tenantId: string;
  projectId: string;
}

let sharedContext: TestContext | null = null;
let isInitializing = false;

export async function getTestContext(): Promise<TestContext> {
  if (sharedContext) {
    await prisma.$connect();
    return sharedContext;
  }

  // Handle concurrent requests if isolate: false is somehow parallel
  if (isInitializing) {
    while (!sharedContext) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return sharedContext!;
  }

  isInitializing = true;
  try {
    const { app } = await createTestApp();
    await cleanDatabase();
    const auth = await createAuthenticatedUser(app);
    const project = await seedProject(app, auth.accessToken);

    sharedContext = {
      app,
      token: auth.accessToken,
      tenantId: auth.tenantId,
      projectId: project.id,
    };
  } finally {
    isInitializing = false;
  }

  return sharedContext;
}

export async function createAuthenticatedUser(
  app: FastifyInstance,
  overrides?: { email?: string; password?: string; tenantName?: string },
) {
  const email = overrides?.email || `test-${Date.now()}@example.com`;
  const password = overrides?.password || "Password123!";
  const tenantName = overrides?.tenantName || `Tenant ${Date.now()}`;

  const response = await app.inject({
    method: "POST",
    url: "/api/v1/auth/register",
    payload: {
      email,
      password,
      name: "Test User",
      tenantName,
    },
  });

  if (response.statusCode !== 201) {
    throw new Error(`Failed to create authenticated user: ${response.body}`);
  }

  const data = response.json();
  const refreshTokenCookie = response.cookies.find(
    (c) => c.name === "refreshToken",
  );

  return {
    user: data.data.user,
    tenantId: data.data.tenantId,
    accessToken: data.data.tokens.accessToken,
    refreshToken: refreshTokenCookie?.value || "",
  };
}

export function injectAuthenticated(
  app: FastifyInstance,
  token: string,
  opts: InjectOptions | string,
) {
  const options: InjectOptions =
    typeof opts === "string" ? { url: opts } : opts;
  const isPost = options.method?.toUpperCase() === "POST";
  const existingHeaders = (options.headers || {}) as Record<string, string>;
  const hasIdempotencyKey = Boolean(
    existingHeaders["Idempotency-Key"] || existingHeaders["idempotency-key"],
  );

  const headers = {
    ...(isPost && !hasIdempotencyKey
      ? { "Idempotency-Key": `test-key-${Math.random().toString(36).slice(2)}` }
      : {}),
    ...existingHeaders,
    Authorization: `Bearer ${token}`,
  };

  return app.inject({
    ...options,
    headers,
  });
}

export async function createSecondTenant(
  app: FastifyInstance,
  emailPrefix = "second",
) {
  return createAuthenticatedUser(app, {
    email: `${emailPrefix}-${Date.now()}@example.com`,
    tenantName: `Second Tenant ${Date.now()}`,
  });
}

export async function seedProject(
  app: FastifyInstance,
  token: string,
  data?: Record<string, unknown>,
) {
  const response = await injectAuthenticated(app, token, {
    method: "POST",
    url: "/api/v1/projects",
    payload: {
      name: "Test Project",
      projectType: "commercial",
      ...data,
    },
  });

  return response.json().data;
}

export async function seedTask(
  app: FastifyInstance,
  token: string,
  projectId: string,
  data?: Record<string, unknown>,
) {
  const response = await injectAuthenticated(app, token, {
    method: "POST",
    url: "/api/v1/tasks",
    payload: {
      projectId,
      title: "Test Task",
      priority: "medium",
      ...data,
    },
  });

  return response.json().data;
}

export async function cleanDatabase() {
  try {
    // For a deterministic truncate that doesn't rely on querying pg_tables:
    const tableNames = await prisma.$queryRaw<
      Array<{ tablename: string }>
    >`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename != '_prisma_migrations'`;

    if (tableNames.length > 0) {
      const truncateQuery = tableNames
        .map((t) => `"public"."${t.tablename}"`)
        .join(", ");
      await prisma.$executeRawUnsafe(
        `TRUNCATE TABLE ${truncateQuery} CASCADE;`,
      );
    }
  } catch (error) {
    console.error("Database cleanup failed:", error);
  }
}
