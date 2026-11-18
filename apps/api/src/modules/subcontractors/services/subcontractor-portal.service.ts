import { prisma } from "@pillar/database";
import * as argon2 from "argon2";
import crypto from "node:crypto";
import { logger } from "@/common/logger.js";

const DUMMY_PORTAL_HASH =
  "$argon2id$v=19$m=65536,t=3,p=4$c29tZXJhbmRvbXNhbHQ$YXJnb24yaWRoYXNob3V0cHV0Zm9yZHVtbXk";

export const verifyPortalSecret = async (
  plainSecret: string,
  storedHash: string | null,
): Promise<boolean> => {
  if (!storedHash) {
    // Run dummy check to resist timing attacks
    try {
      await argon2.verify(DUMMY_PORTAL_HASH, plainSecret);
    } catch {
      // ignore dummy verify errors
    }
    return false;
  }

  // Modern Argon2 hash format
  if (storedHash.startsWith("$argon2")) {
    try {
      return await argon2.verify(storedHash, plainSecret);
    } catch (err) {
      logger.error(err, "Error verifying subcontractor portal secret");
      return false;
    }
  }

  // Backward-compatibility: Legacy SHA-256 hex hash (64 hex characters)
  if (/^[a-f0-9]{64}$/i.test(storedHash)) {
    const computedHash = crypto
      .createHash("sha256")
      .update(plainSecret)
      .digest("hex");
    const storedBuf = Buffer.from(storedHash, "utf8");
    const computedBuf = Buffer.from(computedHash, "utf8");
    if (storedBuf.length === computedBuf.length) {
      return crypto.timingSafeEqual(storedBuf, computedBuf);
    }
    return false;
  }

  return false;
};

export const loginSubcontractor = async (
  tenantId: string,
  email: string,
  accessToken: string,
  signJwt: (
    payload: Record<string, unknown>,
    options?: Record<string, unknown>,
  ) => string,
) => {
  const subcontractor = await prisma.subcontractor.findFirst({
    where: { tenantId, email, deletedAt: null },
  });

  if (!subcontractor || !subcontractor.isActive) {
    await verifyPortalSecret(accessToken, null);
    return { error: "INVALID_CREDENTIALS" };
  }

  const isValid = await verifyPortalSecret(
    accessToken,
    subcontractor.portalSecretHash,
  );

  if (!isValid || !subcontractor.portalSecretHash) {
    return { error: "INVALID_CREDENTIALS" };
  }

  const token = signJwt(
    {
      subcontractorId: subcontractor.id,
      tenantId: subcontractor.tenantId,
      type: "subcontractor",
    },
    { expiresIn: "24h" },
  );

  return { data: { token, subcontractor } };
};

export const verifyActiveSubcontractor = async (
  subId: string,
  tenantId: string,
): Promise<boolean> => {
  const sub = await prisma.subcontractor.findFirst({
    where: {
      id: subId,
      tenantId,
      isActive: true,
      deletedAt: null,
      portalSecretHash: { not: null },
    },
    select: { id: true, tenantId: true },
  });

  return Boolean(sub && sub.tenantId === tenantId);
};

export const getSubcontractorProfile = async (
  subId: string,
  tenantId: string,
) => {
  const sub = await prisma.subcontractor.findFirst({
    where: { id: subId, tenantId, deletedAt: null },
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
    return { error: "NOT_FOUND" };
  }

  return { data: sub };
};

export const getSubcontractorTasks = async (
  subId: string,
  tenantId: string,
) => {
  const tasks = await prisma.task.findMany({
    where: {
      subcontractorId: subId,
      tenantId,
      deletedAt: null,
    },
    include: {
      project: { select: { id: true, name: true } },
    },
    orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
    take: 50,
  });

  return { data: tasks };
};

export const updateTaskProgress = async (
  taskId: string,
  subId: string,
  tenantId: string,
  data: { progressPercent: number },
) => {
  const task = await prisma.task.findFirst({
    where: { id: taskId, subcontractorId: subId, tenantId, deletedAt: null },
  });

  if (!task) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.task.update({
    where: { id: taskId },
    data: {
      progressPercent: data.progressPercent,
      status:
        data.progressPercent === 100
          ? "completed"
          : data.progressPercent === 0
            ? "pending"
            : "in_progress",
      completedAt: data.progressPercent === 100 ? new Date() : null,
    },
    include: {
      project: { select: { id: true, name: true } },
    },
  });

  return { data: updated };
};
