import { FastifyInstance, InjectOptions } from "fastify";
import { buildApp } from "../../app.js";
import { prisma } from "@pillar/database";

export async function createTestApp() {
  const app = (await buildApp()) as unknown as FastifyInstance;
  await app.ready();

  const cleanup = async () => {
    await app.close();
  };

  return { app, cleanup };
}

export async function createAuthenticatedUser(
  app: FastifyInstance,
  overrides?: { email?: string; password?: string; tenantName?: string }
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
  return {
    user: data.data.user,
    tenantId: data.data.tenantId,
    accessToken: data.data.tokens.accessToken,
    refreshToken: data.data.tokens.refreshToken,
  };
}

export function injectAuthenticated(
  app: FastifyInstance,
  token: string,
  opts: InjectOptions | string
) {
  const options: InjectOptions = typeof opts === "string" ? { url: opts } : opts;
  const headers = {
    ...(options.headers || {}),
    Authorization: `Bearer ${token}`,
  };

  return app.inject({
    ...options,
    headers,
  });
}

export async function createSecondTenant(
  app: FastifyInstance,
  emailPrefix = "second"
) {
  return createAuthenticatedUser(app, {
    email: `${emailPrefix}-${Date.now()}@example.com`,
    tenantName: `Second Tenant ${Date.now()}`,
  });
}

export async function seedProject(
  app: FastifyInstance,
  token: string,
  data?: any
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
  data?: any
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
  const tableNames = await prisma.$queryRaw<
    Array<{ tablename: string }>
  >`SELECT tablename FROM pg_tables WHERE schemaname='public'`;

  const tables = tableNames
    .map(({ tablename }) => tablename)
    .filter((name) => name !== "_prisma_migrations")
    .map((name) => `"public"."${name}"`)
    .join(", ");

  try {
    await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${tables} CASCADE;`);
  } catch (error) {
    console.error("Database cleanup failed:", error);
  }
}
