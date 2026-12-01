import type { FastifyPluginAsync, FastifyReply } from "fastify";
import fp from "fastify-plugin";
import { ZodError } from "zod";
import { Prisma } from "@pillar/database";
import { serverConfig } from "@pillar/config";
import * as Sentry from "@sentry/node";
import { AppError } from "@/common/errors.js";
import {
  sendBadRequest,
  sendConflict,
  sendNotFound,
  sendUnauthorized,
  sendPayloadTooLarge,
  sendServiceUnavailable,
} from "@/common/utils/response.util.js";

const STATUS_TO_CODE: Record<number, string> = {
  400: "BAD_REQUEST",
  401: "UNAUTHORIZED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  413: "PAYLOAD_TOO_LARGE",
  422: "UNPROCESSABLE_ENTITY",
  429: "TOO_MANY_REQUESTS",
  500: "INTERNAL_SERVER_ERROR",
  503: "SERVICE_UNAVAILABLE",
};

interface FastifyErrorWithStatus extends Error {
  statusCode?: number;
  code?: string;
}

type PrismaKnownErrorDescriptor =
  | { status: 400; code: string; message: string }
  | { status: 404; resource: string }
  | { status: 409; code: string; message: string }
  | { status: 503; code: string; message: string };

const PRISMA_KNOWN_ERROR_MAP = new Map<string, PrismaKnownErrorDescriptor>([
  [
    "P2000",
    {
      status: 400,
      code: "BAD_REQUEST",
      message: "Input value exceeds maximum allowed column length",
    },
  ],
  [
    "P2002",
    {
      status: 409,
      code: "CONFLICT",
      message: "Resource already exists",
    },
  ],
  [
    "P2003",
    {
      status: 409,
      code: "CONFLICT",
      message: "Foreign key constraint failed",
    },
  ],
  [
    "P2014",
    {
      status: 409,
      code: "CONFLICT",
      message: "Relation violation",
    },
  ],
  [
    "P2024",
    {
      status: 503,
      code: "SERVICE_UNAVAILABLE",
      message: "Database connection pool timed out. Please retry.",
    },
  ],
  [
    "P2025",
    {
      status: 404,
      resource: "Resource",
    },
  ],
  [
    "P2034",
    {
      status: 409,
      code: "CONFLICT",
      message: "Transaction write conflict. Please retry.",
    },
  ],
]);

// Safe runtime type guards avoid TypeError if Prisma is partially mocked in unit tests
const isPrismaKnownRequestError = (
  error: unknown,
): error is Prisma.PrismaClientKnownRequestError =>
  typeof Prisma?.PrismaClientKnownRequestError === "function" &&
  error instanceof Prisma.PrismaClientKnownRequestError;

const isPrismaValidationError = (
  error: unknown,
): error is Prisma.PrismaClientValidationError =>
  typeof Prisma?.PrismaClientValidationError === "function" &&
  error instanceof Prisma.PrismaClientValidationError;

const isPrismaInitializationError = (
  error: unknown,
): error is Prisma.PrismaClientInitializationError =>
  typeof Prisma?.PrismaClientInitializationError === "function" &&
  error instanceof Prisma.PrismaClientInitializationError;

function sendMappedPrismaError(
  reply: FastifyReply,
  descriptor: PrismaKnownErrorDescriptor,
) {
  switch (descriptor.status) {
    case 400:
      return sendBadRequest(reply, descriptor.code, descriptor.message);
    case 404:
      return sendNotFound(reply, descriptor.resource);
    case 409:
      return sendConflict(reply, descriptor.code, descriptor.message);
    case 503:
      return sendServiceUnavailable(reply, descriptor.code, descriptor.message);
  }
}

function resolveErrorStatusCode(error: unknown): number {
  if (error instanceof AppError) return error.statusCode;
  if (error instanceof ZodError) return 400;
  if (isPrismaValidationError(error)) return 400;
  if (isPrismaInitializationError(error)) return 503;
  if (isPrismaKnownRequestError(error)) {
    return PRISMA_KNOWN_ERROR_MAP.get(error.code)?.status ?? 500;
  }

  const err = error as FastifyErrorWithStatus;
  if (err.code?.startsWith("FST_JWT_")) return 401;
  if (err.code === "FST_ERR_CTP_BODY_TOO_LARGE") return 413;
  return err.statusCode || 500;
}

const errorHandlerAsync: FastifyPluginAsync = async (fastify) => {
  fastify.setErrorHandler((error, request, reply) => {
    request.log.error(error);
    const err = error as FastifyErrorWithStatus;
    const resolvedStatusCode = resolveErrorStatusCode(error);

    if (resolvedStatusCode >= 500) {
      Sentry.withScope((scope) => {
        if (request.userId) {
          scope.setUser({ id: request.userId });
        }
        if (request.tenantId) {
          scope.setTag("tenantId", request.tenantId);
        }
        const sensitiveRoutes = [
          "/auth/login",
          "/auth/register",
          "/auth/refresh",
        ];
        const isSensitive = sensitiveRoutes.some((r) =>
          request.url.includes(r),
        );
        scope.setExtra("body", isSensitive ? "[REDACTED]" : request.body);
        scope.setExtra("query", request.query);
        scope.setExtra("params", request.params);
        Sentry.captureException(error);
      });
    }

    // Handle application errors
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({
        success: false,
        error: {
          code: error.code,
          message: error.message,
          ...(error.details ? { details: error.details } : {}),
        },
      });
    }

    // Handle Zod validation errors
    if (error instanceof ZodError) {
      return sendBadRequest(
        reply,
        "VALIDATION_ERROR",
        "Validation failed",
        error.flatten().fieldErrors,
      );
    }

    // Handle Prisma errors with sanitized envelopes
    if (isPrismaValidationError(error)) {
      return sendBadRequest(
        reply,
        "VALIDATION_ERROR",
        "Invalid database query parameters",
      );
    }

    if (isPrismaInitializationError(error)) {
      return sendServiceUnavailable(
        reply,
        "SERVICE_UNAVAILABLE",
        "Database service unavailable",
      );
    }

    if (isPrismaKnownRequestError(error)) {
      const descriptor = PRISMA_KNOWN_ERROR_MAP.get(error.code);
      if (descriptor) {
        return sendMappedPrismaError(reply, descriptor);
      }
    }

    if (err.code && err.code.startsWith("FST_JWT_")) {
      return sendUnauthorized(
        reply,
        "UNAUTHORIZED",
        "Invalid or expired token",
      );
    }

    if (err.code === "FST_ERR_CTP_BODY_TOO_LARGE") {
      return sendPayloadTooLarge(
        reply,
        "PAYLOAD_TOO_LARGE",
        "Request body is too large",
      );
    }

    // Handle HTTP errors from @fastify/sensible and standard error properties
    const statusCode = err.statusCode || 500;

    let message = err.message;
    // Obscure 500+ errors in all non-development environments (production, staging, test, etc.)
    const isDevelopment =
      (process.env.NODE_ENV === "development" || serverConfig.isDev) &&
      !serverConfig.isProd &&
      !serverConfig.isStaging &&
      process.env.NODE_ENV !== "production" &&
      process.env.NODE_ENV !== "staging";

    if (statusCode >= 500 && !isDevelopment) {
      message = "Internal server error";
    } else if (!message && statusCode >= 500) {
      message = "Internal server error";
    }

    // eslint-disable-next-line security/detect-object-injection
    const code = STATUS_TO_CODE[statusCode] || "ERROR";

    return reply.status(statusCode).send({
      success: false,
      error: { code, message },
    });
  });
};

export const errorHandler = fp(errorHandlerAsync, {
  name: "error-handler",
});
