import type { FastifyPluginAsync } from "fastify";
import {
  Permission,
  CreatePaymentApplicationSchema,
  UpdatePaymentApplicationStatusSchema,
} from "@pillar/shared";
import PdfPrinter from "pdfmake";
import { requirePermissions } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendBadRequest,
} from "@/common/utils/response.util.js";
import {
  paginationQuerySchema,
  projectIdParamSchema,
} from "@/common/schemas/common.schema.js";
import * as PaymentApplicationService from "@/modules/finance/services/payment-application.service.js";

export const paymentApplicationRoutes: FastifyPluginAsync = async (fastify) => {
  // 1. List payment applications for a project
  fastify.get(
    "/projects/:projectId",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const query = paginationQuerySchema.parse(request.query || {});
      const tenantId = requireTenantId(request);

      const result = await PaymentApplicationService.getPaymentApplications(
        projectId,
        tenantId,
        query,
      );

      reply.header("X-Total-Count", String(result.pagination.total));
      reply.header("X-Page", String(result.pagination.page));
      reply.header("X-Limit", String(result.pagination.limit));
      reply.header("X-Total-Pages", String(result.pagination.totalPages));

      return reply.status(200).send({
        success: true,
        data: result.data,
        pagination: result.pagination,
      });
    },
  );

  // 1b. Seed next payment application for a project (carrying forward previous amounts)
  fastify.get(
    "/projects/:projectId/next",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const { subcontractorId } = request.query as { subcontractorId?: string };
      const tenantId = requireTenantId(request);

      const result = await PaymentApplicationService.seedNextPaymentApplication(
        projectId,
        tenantId,
        subcontractorId,
      );

      return sendSuccess(reply, result.data);
    },
  );

  // 2. Get a single payment application with line items
  fastify.get(
    "/:id",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);

      const result = await PaymentApplicationService.getPaymentApplicationById(
        id,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Payment application");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // 3. Create a payment application
  fastify.post(
    "/",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requirePermissions([Permission.MANAGE_PAYMENTS]),
        fastify.requireIdempotency,
      ],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const data = CreatePaymentApplicationSchema.parse(request.body);

      const result = await PaymentApplicationService.createPaymentApplication(
        tenantId,
        data,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendCreated(reply, result.data);
    },
  );

  // 4. Update status
  fastify.put(
    "/:id/status",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requirePermissions([Permission.MANAGE_PAYMENTS]),
      ],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const { status } = UpdatePaymentApplicationStatusSchema.parse(
        request.body,
      );

      const result =
        await PaymentApplicationService.updatePaymentApplicationStatus(
          id,
          tenantId,
          status,
          userId,
        );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Payment application");
      }

      if (result.error) {
        return sendBadRequest(
          reply,
          result.error,
          result.message || "Failed to update payment application status",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  // 5. Generate PDF
  fastify.get(
    "/:id/pdf",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);

      const payApp = await fastify.prisma.paymentApplication.findUnique({
        where: { id, tenantId },
        include: {
          project: {
            include: {
              tenant: { select: { name: true } },
              contacts: {
                where: {
                  deletedAt: null,
                  role: {
                    in: [
                      "Owner",
                      "owner",
                      "Client",
                      "client",
                      "Developer",
                      "developer",
                    ],
                  },
                },
                orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
              },
            },
          },
          subcontractor: true,
          lineItems: true,
        },
      });

      if (!payApp || payApp.deletedAt) {
        return sendNotFound(reply, "Payment application");
      }

      // Resolve dynamic owner name from project directory contacts, tenant name, or fallback
      const ownerContact = payApp.project.contacts?.[0];
      const ownerName =
        ownerContact?.company ||
        ownerContact?.name ||
        payApp.project.tenant?.name ||
        "Project Owner";

      // Resolve dynamic submitting contractor name from subcontractor profile, tenant name, or fallback
      const contractorName =
        payApp.subcontractor?.companyName ||
        payApp.subcontractor?.contactName ||
        payApp.project.tenant?.name ||
        "General Contractor";

      // Setup basic standard fonts for pdfmake (no external TTF files needed if using standard)
      const fonts = {
        Helvetica: {
          normal: "Helvetica",
          bold: "Helvetica-Bold",
          italics: "Helvetica-Oblique",
          bolditalics: "Helvetica-BoldOblique",
        },
      };
      const printer = new (PdfPrinter as unknown as new (fonts: unknown) => {
        createPdfKitDocument: (docDefinition: unknown) => NodeJS.ReadableStream;
      })(fonts);

      const docDefinition: Record<string, unknown> = {
        defaultStyle: { font: "Helvetica", fontSize: 10 },
        content: [
          {
            text: "APPLICATION AND CERTIFICATE FOR PAYMENT",
            style: "header",
            alignment: "center",
            margin: [0, 0, 0, 20],
          },

          {
            columns: [
              {
                width: "50%",
                text: `TO OWNER: ${ownerName}\nPROJECT: ${payApp.project.name}\nAPPLICATION NO: ${payApp.applicationNumber}`,
              },
              {
                width: "50%",
                text: `FROM CONTRACTOR: ${contractorName}\nPERIOD TO: ${payApp.periodEnd.toISOString().split("T")[0]}\nPROJECT NOS: ${payApp.projectId.slice(0, 8)}`,
              },
            ],
            margin: [0, 0, 0, 20],
          },

          {
            text: "CONTRACTOR'S APPLICATION FOR PAYMENT",
            style: "subheader",
            margin: [0, 0, 0, 10],
          },
          {
            table: {
              widths: ["*", "20%"],
              body: [
                [
                  "1. ORIGINAL CONTRACT SUM",
                  `$${payApp.originalContractSum.toNumber().toFixed(2)}`,
                ],
                [
                  "2. Net change by Change Orders",
                  `$${payApp.netChangeByChangeOrders.toNumber().toFixed(2)}`,
                ],
                [
                  "3. CONTRACT SUM TO DATE (Line 1 ± 2)",
                  `$${payApp.contractSumToDate.toNumber().toFixed(2)}`,
                ],
                [
                  "4. TOTAL COMPLETED & STORED TO DATE",
                  `$${payApp.totalCompletedAndStored.toNumber().toFixed(2)}`,
                ],
                [
                  `5. RETAINAGE (${payApp.retainagePercentage.toNumber()}% of Completed Work)`,
                  `$${payApp.totalRetainage.toNumber().toFixed(2)}`,
                ],
                [
                  "6. TOTAL EARNED LESS RETAINAGE (Line 4 Less Line 5 Total)",
                  `$${payApp.totalEarnedLessRetainage.toNumber().toFixed(2)}`,
                ],
                [
                  "7. LESS PREVIOUS CERTIFICATES FOR PAYMENT",
                  `$${payApp.lessPreviousCertificates.toNumber().toFixed(2)}`,
                ],
                [
                  "8. CURRENT PAYMENT DUE",
                  `$${payApp.currentPaymentDue.toNumber().toFixed(2)}`,
                ],
                [
                  "9. BALANCE TO FINISH, INCLUDING RETAINAGE",
                  `$${payApp.balanceToFinish.toNumber().toFixed(2)}`,
                ],
              ],
            },
          },

          {
            text: "\nCONTINUATION SHEET",
            style: "subheader",
            margin: [0, 20, 0, 10],
          },
          {
            table: {
              headerRows: 1,
              widths: ["*", 60, 60, 60, 60, 50, 60, 60],
              body: [
                [
                  "DESCRIPTION OF WORK",
                  "SCHEDULED VALUE",
                  "PREVIOUS COMPLETED",
                  "COMPLETED THIS PERIOD",
                  "PRESENTLY STORED",
                  "% COMP",
                  "BALANCE TO FINISH",
                  "RETAINAGE",
                ],
                ...payApp.lineItems.map((li) => [
                  li.description,
                  li.scheduledValue.toNumber().toFixed(2),
                  li.workCompletedFromPrevious.toNumber().toFixed(2),
                  li.workCompletedThisPeriod.toNumber().toFixed(2),
                  li.materialsPresentlyStored.toNumber().toFixed(2),
                  li.percentageComplete.toNumber().toFixed(1) + "%",
                  li.balanceToFinish.toNumber().toFixed(2),
                  li.retainage.toNumber().toFixed(2),
                ]),
              ],
            },
          },
        ],
        styles: {
          header: { fontSize: 18, bold: true },
          subheader: { fontSize: 14, bold: true },
        },
      };

      const pdfDoc = printer.createPdfKitDocument(docDefinition);

      reply.header("Content-Type", "application/pdf");
      reply.header(
        "Content-Disposition",
        `attachment; filename="Payment_Application_${payApp.applicationNumber}.pdf"`,
      );

      return reply.send(pdfDoc);
    },
  );
};
