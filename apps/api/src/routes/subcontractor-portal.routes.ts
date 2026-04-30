import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import * as argon2 from "argon2";

// ─── Zod Schemas ─────────────────────────────────────────────────────────────

const loginSchema = z.object({
  tenantId: z.string().uuid(),
  email: z.string().email(),
  accessToken: z.string().min(1),
});

const updateProgressSchema = z.object({
  progressPercent: z.number().int().min(0).max(100),
  notes: z.string().optional(),
});

// Pre-computed dummy hash so argon2.verify always runs, preventing timing-based
// subcontractor enumeration. Same pattern used in auth.routes.ts.
const DUMMY_PORTAL_HASH =
  "$argon2id$v=19$m=65536,t=3,p=4$c29tZXJhbmRvbXNhbHQ$YXJnb24yaWRoYXNob3V0cHV0Zm9yZHVtbXk";

type SubcontractorPortalJwtPayload = {
  subcontractorId: string;
  tenantId: string;
  type: "subcontractor";
};

/**
 * Verifies a plaintext portal secret against a stored argon2 hash.
 * Always runs the full argon2 computation to prevent timing attacks.
 */
async function verifyPortalSecret(
  plainSecret: string,
  storedHash: string | null,
): Promise<boolean> {
  const hashToCheck = storedHash ?? DUMMY_PORTAL_HASH;
  try {
    return await argon2.verify(hashToCheck, plainSecret);
  } catch {
    return false;
  }
}

// ─── Route Plugin ────────────────────────────────────────────────────────────
// This is registered OUTSIDE the main auth guard since subcontractors
// have their own authentication via access tokens.

export const subcontractorPortalRoutes: FastifyPluginAsync = async (
  fastify,
) => {
  // Login — validates subcontractor access via email + hashed portal secret
  fastify.post("/auth/login", async (request, reply) => {
    const body = loginSchema.parse(request.body);

    // Find subcontractor deterministically by uniquely identifying tenantId + email
    const subcontractor = await fastify.prisma.subcontractor.findFirst({
      where: {
        tenantId: body.tenantId,
        email: body.email,
      },
    });

    if (!subcontractor || !subcontractor.isActive) {
      // Run a dummy verify to prevent timing-based enumeration
      await verifyPortalSecret(body.accessToken, null);
      return reply.status(401).send({
        success: false,
        error: {
          code: "INVALID_CREDENTIALS",
          message: "Invalid email or access token",
        },
      });
    }

    // Securely verify the provided access token against the stored hash.
    // If portalSecretHash is null, this runs against DUMMY_PORTAL_HASH
    // to prevent timing-based user enumeration.
    const isValid = await verifyPortalSecret(
      body.accessToken,
      subcontractor.portalSecretHash,
    );

    if (!isValid || !subcontractor.portalSecretHash) {
      return reply.status(401).send({
        success: false,
        error: {
          code: "INVALID_CREDENTIALS",
          message: "Invalid email or access token",
        },
      });
    }

    // Generate a limited JWT for the subcontractor
    const token = fastify.jwt.sign(
      {
        subcontractorId: subcontractor.id,
        tenantId: subcontractor.tenantId,
        type: "subcontractor",
      },
      { expiresIn: "24h" },
    );

    return reply.send({
      success: true,
      data: {
        token,
        subcontractor: {
          id: subcontractor.id,
          companyName: subcontractor.companyName,
          contactName: subcontractor.contactName,
          email: subcontractor.email,
          trade: subcontractor.trade,
        },
      },
    });
  });

  // ── Protected sub-portal routes (require subcontractor JWT) ──────────────

  // Middleware: verify subcontractor JWT
  const verifySubToken = async (
    request: {
      headers: { authorization?: string };
      subcontractorId?: string;
      tenantId?: string;
    },
    reply: { status: (code: number) => { send: (body: unknown) => void } },
  ) => {
    const authHeader = request.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Access token required" },
      });
    }

    try {
      const token = authHeader.slice(7);
      const decoded = fastify.jwt.verify<SubcontractorPortalJwtPayload>(token);
      if (decoded.type !== "subcontractor") {
        return reply.status(403).send({
          success: false,
          error: { code: "FORBIDDEN", message: "Invalid token type" },
        });
      }
      request.subcontractorId = decoded.subcontractorId;
      request.tenantId = decoded.tenantId;
    } catch {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Invalid or expired token" },
      });
    }
  };

  // Get subcontractor profile
  fastify.get(
    "/profile",
    { preHandler: [verifySubToken] },
    async (request, reply) => {
      const subId = request.subcontractorId;
      const tenantId = request.tenantId;

      const sub = await fastify.prisma.subcontractor.findFirst({
        where: { id: subId, tenantId },
        select: {
          id: true,
          companyName: true,
          contactName: true,
          email: true,
          phone: true,
          trade: true,
          rating: true,
          completedJobs: true,
          onTimePercent: true,
        },
      });

      if (!sub) {
        return reply.status(404).send({
          success: false,
          error: { code: "NOT_FOUND", message: "Subcontractor not found" },
        });
      }

      return reply.send({ success: true, data: sub });
    },
  );

  // Get assigned tasks
  fastify.get(
    "/tasks",
    { preHandler: [verifySubToken] },
    async (request, reply) => {
      const subId = request.subcontractorId;
      const tenantId = request.tenantId;

      const tasks = await fastify.prisma.task.findMany({
        where: {
          subcontractorId: subId,
          tenantId,
        },
        include: {
          project: { select: { id: true, name: true } },
        },
        orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
      });

      return reply.send({ success: true, data: tasks });
    },
  );

  // Update task progress
  fastify.patch(
    "/tasks/:taskId/progress",
    { preHandler: [verifySubToken] },
    async (request, reply) => {
      const { taskId } = z
        .object({ taskId: z.string().uuid() })
        .parse(request.params);
      const subId = request.subcontractorId;
      const tenantId = request.tenantId;
      const body = updateProgressSchema.parse(request.body);

      // Verify task belongs to this subcontractor
      const task = await fastify.prisma.task.findFirst({
        where: { id: taskId, subcontractorId: subId, tenantId },
      });

      if (!task) {
        return reply.status(404).send({
          success: false,
          error: {
            code: "NOT_FOUND",
            message: "Task not found or not assigned to you",
          },
        });
      }

      const updated = await fastify.prisma.task.update({
        where: { id: taskId },
        data: {
          progressPercent: body.progressPercent,
          status:
            body.progressPercent === 100
              ? "completed"
              : body.progressPercent === 0
                ? "pending"
                : "in_progress",
          completedAt: body.progressPercent === 100 ? new Date() : null,
        },
        include: {
          project: { select: { id: true, name: true } },
        },
      });

      return reply.send({ success: true, data: updated });
    },
  );
};

// Type augmentation
declare module "fastify" {
  interface FastifyRequest {
    subcontractorId?: string;
  }
}
