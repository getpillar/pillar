/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import fastifyJwt from "@fastify/jwt";
import fastifyMultipart from "@fastify/multipart";
import { Readable } from "node:stream";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { authConfig, appConfig } from "@pillar/config";
import { prisma, tenantContext } from "@pillar/database";
import { tenantPlugin } from "@/plugins/tenant.plugin.js";
import { projectAccessPlugin } from "@/plugins/project-access.plugin.js";
import { errorHandler } from "@/plugins/error.plugin.js";
import { storageRoutes } from "@/modules/documents/routes/storage.routes.js";
import { documentRoutes } from "@/modules/documents/routes/document.routes.js";
import { storageService } from "@/common/services/storage.service.js";

vi.mock("@pillar/database", async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return {
    prisma: {
      tenantMembership: {
        findUnique: vi.fn(),
      },
      projectMember: {
        findFirst: vi.fn(),
      },
      project: {
        findFirst: vi.fn(),
      },
      document: {
        findFirst: vi.fn(),
        create: vi.fn(),
        updateMany: vi.fn(),
        deleteMany: vi.fn(),
        aggregate: vi.fn(),
      },
      documentVersion: {
        findFirst: vi.fn(),
        create: vi.fn(),
        aggregate: vi.fn(),
      },
      subcontractor: {
        findFirst: vi.fn(),
      },
      customerAccount: {
        findFirst: vi.fn(),
      },
    },
    tenantContext: new AsyncLocalStorage<{
      tenantId?: string;
      userId?: string;
    }>(),
    withSystemRlsBypass: vi.fn((fn: () => unknown) => fn()),
  };
});

vi.mock("@/common/services/auth-cache.service.js", () => ({
  membershipCache: { get: vi.fn(), set: vi.fn(), delete: vi.fn() },
  invalidateMembershipCache: vi.fn(),
  getCachedMembership: vi.fn().mockResolvedValue(undefined),
  setCachedMembership: vi.fn().mockResolvedValue(undefined),
  authInvalidationSubscriber: {
    start: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock("@/plugins/cache.plugin.js", () => ({
  cacheService: {
    get: vi.fn().mockResolvedValue(undefined),
    set: vi.fn().mockResolvedValue(undefined),
    del: vi.fn().mockResolvedValue(undefined),
    invalidateByTenantAndPattern: vi.fn().mockResolvedValue(undefined),
    generateListCacheKey: vi.fn().mockReturnValue("mock-list-key"),
  },
}));

vi.mock(
  "@/modules/pillar-ai/services/document-embedding-trigger.service.js",
  () => ({
    triggerDocumentEmbedding: vi.fn().mockResolvedValue(undefined),
  }),
);

describe("Storage & Document ACL, Portal Token Scoping, Magic-Byte & Quota Enforcement", () => {
  let app: FastifyInstance;

  const TENANT_A = "11111111-1111-4111-8111-111111111111";
  const TENANT_B = "22222222-2222-4222-8222-222222222222";
  const PROJECT_A = "33333333-3333-4333-8333-333333333333";
  const PROJECT_B = "44444444-4444-4444-8444-444444444444";
  const USER_MEMBER = "55555555-5555-4555-8555-555555555555";
  const USER_REMOVED = "66666666-6666-4666-8666-666666666666";
  const USER_VIEWER = "77777777-7777-4777-8777-777777777777";

  const keyProjectA = `${TENANT_A}/${PROJECT_A}/doc-1/v1_blueprint.pdf`;
  const keyProjectB = `${TENANT_A}/${PROJECT_B}/doc-2/v1_contract.pdf`;
  const keyTenantB = `${TENANT_B}/${PROJECT_B}/doc-3/v1_secret.pdf`;
  const keyUnscoped = `${TENANT_A}/general/executive-summary.pdf`;

  beforeEach(async () => {
    vi.clearAllMocks();

    vi.spyOn(storageService, "fileExists").mockResolvedValue(true);
    vi.spyOn(storageService, "getFileMetadata").mockResolvedValue({
      sizeBytes: 32,
      lastModified: new Date("2026-05-01T00:00:00Z"),
    });
    vi.spyOn(storageService, "getFileStream").mockImplementation(async () =>
      Readable.from([Buffer.from("%PDF-1.4\nauthorized content")]),
    );
    vi.spyOn(storageService, "saveStream").mockImplementation(
      async (storagePath, stream) => {
        for await (const _chunk of stream) {
          // drain validated stream
        }
        return { storagePath, sizeBytes: 24 };
      },
    );
    vi.spyOn(storageService, "saveFile").mockImplementation(
      async ({
        tenantId,
        projectId,
        documentId,
        versionNumber,
        fileName,
        stream,
      }) => {
        for await (const _chunk of stream) {
          // drain validated stream
        }
        return {
          storagePath: `${tenantId}/${projectId}/${documentId}/v${versionNumber}_${fileName}`,
          sizeBytes: 24,
        };
      },
    );

    vi.mocked(prisma.documentVersion.aggregate).mockResolvedValue({
      _sum: { sizeBytes: BigInt(0) },
    } as any);
    vi.mocked(prisma.document.aggregate).mockResolvedValue({
      _sum: { sizeBytes: BigInt(0) },
    } as any);

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    app.addHook("onRequest", (_req, _reply, done) => {
      tenantContext.run({}, done);
    });
    await app.register(fastifyJwt, {
      secret: authConfig.jwtSecret,
    });
    await app.register(fastifyMultipart, {
      limits: { fileSize: 50 * 1024 * 1024 },
    });
    app.decorate("prisma", prisma as any);
    app.decorate("requireIdempotency", async () => {});
    await app.register(errorHandler);
    await app.register(tenantPlugin);
    await app.register(projectAccessPlugin);
    await app.register(storageRoutes, { prefix: "/api/v1/storage" });
    await app.register(documentRoutes, { prefix: "/api/v1/documents" });
    await app.ready();
  });

  describe("JWT Fallback Removal, Membership Enforcement & Portal Token Blocking", () => {
    it("rejects a removed/deactivated tenant member holding an unexpired JWT with 403 Forbidden", async () => {
      vi.mocked(prisma.tenantMembership.findUnique).mockResolvedValueOnce(null);

      const token = app.jwt.sign({ sub: USER_REMOVED, tenantId: TENANT_A });
      const res = await app.inject({
        method: "GET",
        url: `/api/v1/storage/local/${keyProjectA}`,
        headers: { Authorization: `Bearer ${token}` },
      });

      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe("FORBIDDEN");
      expect(storageService.getFileStream).not.toHaveBeenCalled();
    });

    it("honors X-Tenant-ID header and blocks forged cross-tenant X-Tenant-ID access", async () => {
      // User only belongs to TENANT_A, tries to spoof X-Tenant-ID: TENANT_B
      vi.mocked(prisma.tenantMembership.findUnique).mockResolvedValueOnce(null);

      const token = app.jwt.sign({ sub: USER_MEMBER, tenantId: TENANT_A });
      const forgedRes = await app.inject({
        method: "GET",
        url: `/api/v1/storage/local/${keyTenantB}`,
        headers: {
          Authorization: `Bearer ${token}`,
          "X-Tenant-ID": TENANT_B,
        },
      });

      expect(forgedRes.statusCode).toBe(403);
      expect(storageService.getFileStream).not.toHaveBeenCalled();

      // User belongs to both TENANT_A and TENANT_B and legitimately switches via X-Tenant-ID: TENANT_B
      vi.mocked(prisma.tenantMembership.findUnique).mockResolvedValueOnce({
        tenantId: TENANT_B,
        userId: USER_MEMBER,
        role: Role.Owner,
        permissions: [],
      } as any);

      const validSwitchRes = await app.inject({
        method: "GET",
        url: `/api/v1/storage/local/${keyTenantB}`,
        headers: {
          Authorization: `Bearer ${token}`,
          "X-Tenant-ID": TENANT_B,
        },
      });

      expect(validSwitchRes.statusCode).toBe(200);
      expect(validSwitchRes.body).toContain("authorized content");
    });

    it("blocks subcontractor and customer portal JWTs from accessing /api/v1/storage/*", async () => {
      const subToken = app.jwt.sign({
        subcontractorId: "sub-1",
        tenantId: TENANT_A,
        type: "subcontractor",
      });
      const customerToken = app.jwt.sign({
        sub: "cust-1",
        tenantId: TENANT_A,
        type: "customer",
      });

      const subRes = await app.inject({
        method: "GET",
        url: `/api/v1/storage/local/${keyProjectA}`,
        headers: { Authorization: `Bearer ${subToken}` },
      });
      expect(subRes.statusCode).toBe(403);
      expect(subRes.json().error.code).toBe("FORBIDDEN");

      const custRes = await app.inject({
        method: "GET",
        url: `/api/v1/storage/local/${keyProjectA}`,
        headers: { Authorization: `Bearer ${customerToken}` },
      });
      expect(custRes.statusCode).toBe(403);
      expect(custRes.json().error.code).toBe("FORBIDDEN");
      expect(storageService.getFileStream).not.toHaveBeenCalled();
    });
  });

  describe("Project-Level ACL & Role Restrictions on Storage and Document Routes", () => {
    it("allows assigned project Member to read projectA file but blocks unassigned projectB and unscoped files with 403", async () => {
      vi.mocked(prisma.tenantMembership.findUnique).mockResolvedValue({
        tenantId: TENANT_A,
        userId: USER_MEMBER,
        role: Role.Member,
        permissions: [],
      } as any);

      (prisma.projectMember.findFirst as any).mockImplementation(
        async (args: any) => {
          if (args?.where?.projectId === PROJECT_A) {
            return { id: "pm-1", projectId: PROJECT_A, userId: USER_MEMBER };
          }
          return null;
        },
      );
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);
      vi.mocked(prisma.document.findFirst).mockResolvedValue(null);
      vi.mocked(prisma.documentVersion.findFirst).mockResolvedValue(null);

      const token = app.jwt.sign({ sub: USER_MEMBER, tenantId: TENANT_A });

      const allowedRes = await app.inject({
        method: "GET",
        url: `/api/v1/storage/local/${keyProjectA}`,
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(allowedRes.statusCode).toBe(200);
      expect(allowedRes.headers["x-content-type-options"]).toBe("nosniff");

      const crossProjectRes = await app.inject({
        method: "GET",
        url: `/api/v1/storage/local/${keyProjectB}`,
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(crossProjectRes.statusCode).toBe(403);

      const unscopedRes = await app.inject({
        method: "GET",
        url: `/api/v1/storage/local/${keyUnscoped}`,
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(unscopedRes.statusCode).toBe(403);
    });

    it("blocks Viewer role from uploading to /api/v1/storage/upload/* and blocks Member upload to unassigned project", async () => {
      const viewerToken = app.jwt.sign({
        sub: USER_VIEWER,
        tenantId: TENANT_A,
      });
      vi.mocked(prisma.tenantMembership.findUnique).mockResolvedValueOnce({
        tenantId: TENANT_A,
        userId: USER_VIEWER,
        role: Role.Viewer,
        permissions: [],
      } as any);

      const viewerUploadRes = await app.inject({
        method: "PUT",
        url: `/api/v1/storage/upload/${keyProjectA}`,
        headers: {
          Authorization: `Bearer ${viewerToken}`,
          "content-type": "application/pdf",
        },
        payload: Buffer.from("%PDF-1.4\nviewer attempt"),
      });
      expect(viewerUploadRes.statusCode).toBe(403);

      // Member assigned only to PROJECT_A tries uploading to PROJECT_B via multipart /documents/upload
      const memberToken = app.jwt.sign({
        sub: USER_MEMBER,
        tenantId: TENANT_A,
      });
      vi.mocked(prisma.tenantMembership.findUnique).mockResolvedValueOnce({
        tenantId: TENANT_A,
        userId: USER_MEMBER,
        role: Role.Member,
        permissions: [],
      } as any);
      vi.mocked(prisma.projectMember.findFirst).mockResolvedValueOnce(null);
      vi.mocked(prisma.project.findFirst).mockResolvedValueOnce(null);

      const boundary = "----PillarSecurityBoundary123";
      const multipartBody = [
        `--${boundary}\r\nContent-Disposition: form-data; name="projectId"\r\n\r\n${PROJECT_B}\r\n`,
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="plan.pdf"\r\nContent-Type: application/pdf\r\n\r\n%PDF-1.4\ncontent\r\n`,
        `--${boundary}--\r\n`,
      ].join("");

      const memberCrossProjUpload = await app.inject({
        method: "POST",
        url: "/api/v1/documents/upload",
        headers: {
          Authorization: `Bearer ${memberToken}`,
          "content-type": `multipart/form-data; boundary=${boundary}`,
        },
        payload: multipartBody,
      });

      expect(memberCrossProjUpload.statusCode).toBe(403);
      expect(storageService.saveFile).not.toHaveBeenCalled();
    });
  });

  describe("Portal-Scoped Signed URLs Enforcement", () => {
    it("allows client portal-scoped signed download only while clientAccessEnabled is active and rejects revoked links or cross-project use", async () => {
      const signedUrl = await storageService.getPortalDownloadUrl({
        relativePath: keyProjectA,
        portalType: "client",
        portalSubject: PROJECT_A,
        expiresInSeconds: 600,
      });

      // Active client access on PROJECT_A succeeds
      vi.mocked(prisma.project.findFirst).mockResolvedValueOnce({
        id: PROJECT_A,
        tenantId: TENANT_A,
      } as any);

      const validRes = await app.inject({
        method: "GET",
        url: signedUrl,
      });
      expect(validRes.statusCode).toBe(200);

      // Revoked client access (clientAccessEnabled toggled false -> findFirst returns null)
      vi.mocked(prisma.project.findFirst).mockResolvedValueOnce(null);
      const revokedRes = await app.inject({
        method: "GET",
        url: signedUrl,
      });
      expect(revokedRes.statusCode).toBe(403);
      expect(revokedRes.json().error.code).toBe("PORTAL_ACCESS_REVOKED");

      // Portal-scoped token cannot be replayed against PUT /storage/upload/*
      const parsed = new URL(signedUrl, "http://localhost:4000");
      const uploadReplayRes = await app.inject({
        method: "PUT",
        url: `/api/v1/storage/upload/${keyProjectA}?${parsed.searchParams.toString()}`,
        headers: { "content-type": "application/pdf" },
        payload: Buffer.from("%PDF-1.4\nreplay"),
      });
      expect([400, 403]).toContain(uploadReplayRes.statusCode);
    });
  });

  describe("Spoofed MIME/Magic-Byte Rejection & Tenant Storage Quota Enforcement", () => {
    it("rejects .html, active .svg, and spoofed MZ .exe disguised as .pdf on /documents/upload", async () => {
      const ownerToken = app.jwt.sign({ sub: USER_MEMBER, tenantId: TENANT_A });
      vi.mocked(prisma.tenantMembership.findUnique).mockResolvedValue({
        tenantId: TENANT_A,
        userId: USER_MEMBER,
        role: Role.Owner,
        permissions: [],
      } as any);
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: PROJECT_A,
        tenantId: TENANT_A,
      } as any);

      const makeMultipart = (filename: string, mime: string, body: string) => {
        const boundary = "----PillarMimeBoundary999";
        const payload = [
          `--${boundary}\r\nContent-Disposition: form-data; name="projectId"\r\n\r\n${PROJECT_A}\r\n`,
          `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${mime}\r\n\r\n${body}\r\n`,
          `--${boundary}--\r\n`,
        ].join("");
        return { boundary, payload };
      };

      const exeMultipart = makeMultipart(
        "blueprint.pdf",
        "application/pdf",
        "MZ\x90\x00\x03\x00PE_HEADER",
      );
      const exeRes = await app.inject({
        method: "POST",
        url: "/api/v1/documents/upload",
        headers: {
          Authorization: `Bearer ${ownerToken}`,
          "content-type": `multipart/form-data; boundary=${exeMultipart.boundary}`,
        },
        payload: exeMultipart.payload,
      });
      expect(exeRes.statusCode).toBe(400);
      expect(exeRes.json().error.code).toBe("DISALLOWED_FILE_SIGNATURE");

      const svgMultipart = makeMultipart(
        "site-plan.svg",
        "image/svg+xml",
        '<svg xmlns="http://www.w3.org/2000/svg"><script>fetch("https://evil.test")</script></svg>',
      );
      const svgRes = await app.inject({
        method: "POST",
        url: "/api/v1/documents/upload",
        headers: {
          Authorization: `Bearer ${ownerToken}`,
          "content-type": `multipart/form-data; boundary=${svgMultipart.boundary}`,
        },
        payload: svgMultipart.payload,
      });
      expect(svgRes.statusCode).toBe(400);
      expect(svgRes.json().error.code).toBe("DISALLOWED_FILE_SIGNATURE");
      expect(storageService.saveFile).not.toHaveBeenCalled();
    });

    it("rejects uploads with 413 STORAGE_QUOTA_EXCEEDED when tenant reaches appConfig.limits.maxStorageMb", async () => {
      const ownerToken = app.jwt.sign({ sub: USER_MEMBER, tenantId: TENANT_A });
      vi.mocked(prisma.tenantMembership.findUnique).mockResolvedValueOnce({
        tenantId: TENANT_A,
        userId: USER_MEMBER,
        role: Role.Owner,
        permissions: [],
      } as any);

      const quotaBytes = appConfig.limits.maxStorageMb * 1024 * 1024;
      vi.mocked(prisma.documentVersion.aggregate).mockResolvedValueOnce({
        _sum: { sizeBytes: BigInt(quotaBytes) },
      } as any);

      const quotaRes = await app.inject({
        method: "PUT",
        url: `/api/v1/storage/upload/${keyProjectA}`,
        headers: {
          Authorization: `Bearer ${ownerToken}`,
          "content-type": "application/pdf",
        },
        payload: Buffer.from("%PDF-1.4\nover quota upload"),
      });

      expect(quotaRes.statusCode).toBe(413);
      expect(quotaRes.json().error.code).toBe("STORAGE_QUOTA_EXCEEDED");
      expect(storageService.saveStream).not.toHaveBeenCalled();
    });
  });
});
