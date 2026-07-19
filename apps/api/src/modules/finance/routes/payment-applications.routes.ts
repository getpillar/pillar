import type { FastifyPluginAsync } from "fastify";
import {
  CreatePaymentApplicationSchema,
  UpdatePaymentApplicationStatusSchema,
} from "@pillar/shared";
import PdfPrinter from "pdfmake";
import { requireTenant, requireTenantId } from "@/plugins/tenant.plugin.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
} from "@/common/utils/response.util.js";

// Note: ensure these plugins are correctly referenced or use fastify hooks/decorators directly if needed.
// Given the other routes, we can just rely on request.tenantId and request.userId which are added globally or by earlier plugins.

export const paymentApplicationRoutes: FastifyPluginAsync = async (fastify) => {
  // 1. List payment applications for a project
  fastify.get(
    "/projects/:projectId",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const tenantId = requireTenantId(request);

      const apps = await fastify.prisma.paymentApplication.findMany({
        where: { tenantId, projectId, deletedAt: null },
        orderBy: { applicationNumber: "desc" },
      });

      return sendSuccess(
        reply,
        apps.map((app) => ({
          ...app,
          originalContractSum: app.originalContractSum.toNumber(),
          netChangeByChangeOrders: app.netChangeByChangeOrders.toNumber(),
          contractSumToDate: app.contractSumToDate.toNumber(),
          totalCompletedAndStored: app.totalCompletedAndStored.toNumber(),
          retainagePercentage: app.retainagePercentage.toNumber(),
          totalRetainage: app.totalRetainage.toNumber(),
          totalEarnedLessRetainage: app.totalEarnedLessRetainage.toNumber(),
          lessPreviousCertificates: app.lessPreviousCertificates.toNumber(),
          currentPaymentDue: app.currentPaymentDue.toNumber(),
          balanceToFinish: app.balanceToFinish.toNumber(),
        })),
      );
    },
  );

  // 2. Get a single payment application with line items
  fastify.get(
    "/:id",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);

      const payApp = await fastify.prisma.paymentApplication.findUnique({
        where: { id, tenantId },
        include: { lineItems: true },
      });

      if (!payApp || payApp.deletedAt) {
        return sendNotFound(reply, "Payment application");
      }

      return sendSuccess(reply, {
        ...payApp,
        originalContractSum: payApp.originalContractSum.toNumber(),
        netChangeByChangeOrders: payApp.netChangeByChangeOrders.toNumber(),
        contractSumToDate: payApp.contractSumToDate.toNumber(),
        totalCompletedAndStored: payApp.totalCompletedAndStored.toNumber(),
        retainagePercentage: payApp.retainagePercentage.toNumber(),
        totalRetainage: payApp.totalRetainage.toNumber(),
        totalEarnedLessRetainage: payApp.totalEarnedLessRetainage.toNumber(),
        lessPreviousCertificates: payApp.lessPreviousCertificates.toNumber(),
        currentPaymentDue: payApp.currentPaymentDue.toNumber(),
        balanceToFinish: payApp.balanceToFinish.toNumber(),
        lineItems: payApp.lineItems.map((li) => ({
          ...li,
          scheduledValue: li.scheduledValue.toNumber(),
          workCompletedFromPrevious: li.workCompletedFromPrevious.toNumber(),
          workCompletedThisPeriod: li.workCompletedThisPeriod.toNumber(),
          materialsPresentlyStored: li.materialsPresentlyStored.toNumber(),
          totalCompletedAndStored: li.totalCompletedAndStored.toNumber(),
          percentageComplete: li.percentageComplete.toNumber(),
          balanceToFinish: li.balanceToFinish.toNumber(),
          retainage: li.retainage.toNumber(),
        })),
      });
    },
  );

  // 3. Create a payment application
  fastify.post("/", { preHandler: [requireTenant] }, async (request, reply) => {
    const tenantId = requireTenantId(request);

    const data = CreatePaymentApplicationSchema.parse(request.body);

    const project = await fastify.prisma.project.findUnique({
      where: { id: data.projectId, tenantId },
    });
    if (!project) {
      return sendNotFound(reply, "Project");
    }

    // Calculate macro values
    const originalContractSum = data.lineItems.reduce(
      (acc, curr) => acc + curr.scheduledValue,
      0,
    );
    const netChangeByChangeOrders = 0;
    const contractSumToDate = originalContractSum + netChangeByChangeOrders;

    const totalCompletedAndStored = data.lineItems.reduce(
      (acc, curr) =>
        acc +
        curr.workCompletedFromPrevious +
        curr.workCompletedThisPeriod +
        curr.materialsPresentlyStored,
      0,
    );

    const retainagePercentage = data.retainagePercentage;
    const totalRetainage =
      totalCompletedAndStored * (retainagePercentage / 100);
    const totalEarnedLessRetainage = totalCompletedAndStored - totalRetainage;

    // Previous certificate amounts
    const previousApps = await fastify.prisma.paymentApplication.aggregate({
      where: {
        tenantId,
        projectId: data.projectId,
        applicationNumber: { lt: data.applicationNumber },
        deletedAt: null,
      },
      _sum: {
        currentPaymentDue: true,
      },
    });
    const lessPreviousCertificates = Number(
      previousApps._sum.currentPaymentDue || 0,
    );

    const currentPaymentDue =
      totalEarnedLessRetainage - lessPreviousCertificates;
    const balanceToFinish = contractSumToDate - totalEarnedLessRetainage;

    const payApp = await fastify.prisma.paymentApplication.create({
      data: {
        tenantId,
        projectId: data.projectId,
        subcontractorId: data.subcontractorId || null,
        applicationNumber: data.applicationNumber,
        periodStart: new Date(data.periodStart),
        periodEnd: new Date(data.periodEnd),
        dateOfApplication: new Date(data.dateOfApplication),

        originalContractSum,
        netChangeByChangeOrders,
        contractSumToDate,
        totalCompletedAndStored,
        retainagePercentage,
        totalRetainage,
        totalEarnedLessRetainage,
        lessPreviousCertificates,
        currentPaymentDue,
        balanceToFinish,

        lineItems: {
          create: data.lineItems.map((item) => {
            const itemTotalCompleted =
              item.workCompletedFromPrevious +
              item.workCompletedThisPeriod +
              item.materialsPresentlyStored;
            const itemPercentageComplete =
              item.scheduledValue > 0
                ? (itemTotalCompleted / item.scheduledValue) * 100
                : 0;
            const itemBalanceToFinish =
              item.scheduledValue - itemTotalCompleted;
            const itemRetainage =
              itemTotalCompleted * (retainagePercentage / 100);

            return {
              tenantId,
              budgetItemId: item.budgetItemId || null,
              description: item.description,
              scheduledValue: item.scheduledValue,
              workCompletedFromPrevious: item.workCompletedFromPrevious,
              workCompletedThisPeriod: item.workCompletedThisPeriod,
              materialsPresentlyStored: item.materialsPresentlyStored,
              totalCompletedAndStored: itemTotalCompleted,
              percentageComplete: itemPercentageComplete,
              balanceToFinish: itemBalanceToFinish,
              retainage: itemRetainage,
            };
          }),
        },
      },
      include: { lineItems: true },
    });

    return sendCreated(reply, {
      ...payApp,
      originalContractSum: payApp.originalContractSum.toNumber(),
      netChangeByChangeOrders: payApp.netChangeByChangeOrders.toNumber(),
      contractSumToDate: payApp.contractSumToDate.toNumber(),
      totalCompletedAndStored: payApp.totalCompletedAndStored.toNumber(),
      retainagePercentage: payApp.retainagePercentage.toNumber(),
      totalRetainage: payApp.totalRetainage.toNumber(),
      totalEarnedLessRetainage: payApp.totalEarnedLessRetainage.toNumber(),
      lessPreviousCertificates: payApp.lessPreviousCertificates.toNumber(),
      currentPaymentDue: payApp.currentPaymentDue.toNumber(),
      balanceToFinish: payApp.balanceToFinish.toNumber(),
      lineItems: payApp.lineItems.map((li) => ({
        ...li,
        scheduledValue: li.scheduledValue.toNumber(),
        workCompletedFromPrevious: li.workCompletedFromPrevious.toNumber(),
        workCompletedThisPeriod: li.workCompletedThisPeriod.toNumber(),
        materialsPresentlyStored: li.materialsPresentlyStored.toNumber(),
        totalCompletedAndStored: li.totalCompletedAndStored.toNumber(),
        percentageComplete: li.percentageComplete.toNumber(),
        balanceToFinish: li.balanceToFinish.toNumber(),
        retainage: li.retainage.toNumber(),
      })),
    });
  });

  // 4. Update status
  fastify.put(
    "/:id/status",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);

      const { status } = UpdatePaymentApplicationStatusSchema.parse(
        request.body,
      );

      const existing = await fastify.prisma.paymentApplication.findUnique({
        where: { id, tenantId },
      });
      if (!existing || existing.deletedAt) {
        return sendNotFound(reply, "Payment application");
      }

      const updated = await fastify.prisma.paymentApplication.update({
        where: { id },
        data: { status },
      });

      return sendSuccess(reply, {
        ...updated,
        originalContractSum: updated.originalContractSum.toNumber(),
        netChangeByChangeOrders: updated.netChangeByChangeOrders.toNumber(),
        contractSumToDate: updated.contractSumToDate.toNumber(),
        totalCompletedAndStored: updated.totalCompletedAndStored.toNumber(),
        retainagePercentage: updated.retainagePercentage.toNumber(),
        totalRetainage: updated.totalRetainage.toNumber(),
        totalEarnedLessRetainage: updated.totalEarnedLessRetainage.toNumber(),
        lessPreviousCertificates: updated.lessPreviousCertificates.toNumber(),
        currentPaymentDue: updated.currentPaymentDue.toNumber(),
        balanceToFinish: updated.balanceToFinish.toNumber(),
      });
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
          project: true,
          subcontractor: true,
          lineItems: true,
        },
      });

      if (!payApp || payApp.deletedAt) {
        return sendNotFound(reply, "Payment application");
      }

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
                text: `TO OWNER: Owner Name\nPROJECT: ${payApp.project.name}\nAPPLICATION NO: ${payApp.applicationNumber}`,
              },
              {
                width: "50%",
                text: `PERIOD TO: ${payApp.periodEnd.toISOString().split("T")[0]}\nPROJECT NOS: ${payApp.projectId.slice(0, 8)}`,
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
