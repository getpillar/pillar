/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { prisma } from "@pillar/database";
import { generatePaymentApplicationPdf } from "@/modules/finance/services/payment-application.service.js";

const capturedDocDefinitions: any[] = [];
const mockPdfStream = { pipe: vi.fn(), on: vi.fn(), end: vi.fn() };

vi.mock("pdfmake", () => ({
  default: class MockPdfPrinter {
    createPdfKitDocument(docDefinition: unknown) {
      capturedDocDefinitions.push(docDefinition);
      return mockPdfStream;
    }
  },
}));

vi.mock("@pillar/database", () => ({
  prisma: {
    paymentApplication: {
      findUnique: vi.fn(),
    },
  },
  runInTransaction: vi.fn(),
}));

vi.mock("@/common/queues.js", () => ({
  reportsQueue: { add: vi.fn() },
}));

vi.mock("@/modules/finance/services/ledger.service.js", () => ({
  ledgerService: {},
}));

vi.mock("@/common/utils/sequence.util.js", () => ({
  generateSequenceInt: vi.fn(),
}));

function buildPayAppFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: "pay-app-1",
    tenantId: "tenant-1",
    projectId: "proj-12345678-abcd",
    applicationNumber: 4,
    periodEnd: new Date("2026-08-31T00:00:00.000Z"),
    originalContractSum: 100000,
    netChangeByChangeOrders: 15000,
    contractSumToDate: 115000,
    totalCompletedAndStored: 50000,
    retainagePercentage: 10,
    totalRetainage: 5000,
    totalEarnedLessRetainage: 45000,
    lessPreviousCertificates: 20000,
    currentPaymentDue: 25000,
    balanceToFinish: 70000,
    deletedAt: null,
    project: {
      name: "Northwest Tower",
      tenant: { name: "Tenant GC Corp" },
      contacts: [
        { company: "Horizon Real Estate Trust LLC", name: "David Miller" },
      ],
    },
    subcontractor: {
      companyName: "Acme Electrical Services LLC",
      contactName: "Bob Smith",
    },
    lineItems: [
      {
        description: "Electrical Rough-In",
        scheduledValue: 60000,
        workCompletedFromPrevious: 20000,
        workCompletedThisPeriod: 15000,
        materialsPresentlyStored: 5000,
        percentageComplete: 66.7,
        balanceToFinish: 20000,
        retainage: 4000,
      },
    ],
    ...overrides,
  };
}

describe("Payment Application PDF Generator (generatePaymentApplicationPdf)", () => {
  const tenantId = "tenant-1";
  const payAppId = "pay-app-1";

  beforeEach(() => {
    vi.clearAllMocks();
    capturedDocDefinitions.length = 0;
  });

  it("returns NOT_FOUND when payment application does not exist or is soft-deleted", async () => {
    vi.mocked(prisma.paymentApplication.findUnique).mockResolvedValueOnce(null);
    const missingResult = await generatePaymentApplicationPdf(
      payAppId,
      tenantId,
    );
    expect(missingResult).toEqual({ error: "NOT_FOUND" });
    expect(capturedDocDefinitions).toHaveLength(0);

    vi.mocked(prisma.paymentApplication.findUnique).mockResolvedValueOnce(
      buildPayAppFixture({ deletedAt: new Date("2026-09-01") }) as any,
    );
    const deletedResult = await generatePaymentApplicationPdf(
      payAppId,
      tenantId,
    );
    expect(deletedResult).toEqual({ error: "NOT_FOUND" });
    expect(capturedDocDefinitions).toHaveLength(0);
  });

  it("queries with tenant scoping and resolves primary project contact company and subcontractor company", async () => {
    vi.mocked(prisma.paymentApplication.findUnique).mockResolvedValueOnce(
      buildPayAppFixture() as any,
    );

    const result = await generatePaymentApplicationPdf(payAppId, tenantId);

    expect(prisma.paymentApplication.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: payAppId, tenantId },
        include: expect.objectContaining({
          project: expect.objectContaining({
            include: expect.objectContaining({
              contacts: expect.objectContaining({
                where: expect.objectContaining({ deletedAt: null }),
              }),
            }),
          }),
          subcontractor: true,
          lineItems: true,
        }),
      }),
    );

    expect(result).toEqual({
      data: {
        pdfDoc: mockPdfStream,
        filename: "Payment_Application_4.pdf",
      },
    });

    const doc = capturedDocDefinitions[0];
    const headerColumns = doc.content[1].columns;
    expect(headerColumns[0].text).toBe(
      "TO OWNER: Horizon Real Estate Trust LLC\nPROJECT: Northwest Tower\nAPPLICATION NO: 4",
    );
    expect(headerColumns[1].text).toBe(
      "FROM CONTRACTOR: Acme Electrical Services LLC\nPERIOD TO: 2026-08-31\nPROJECT NOS: proj-123",
    );

    // AIA G702 financial summary rows
    const summaryBody = doc.content[3].table.body;
    expect(summaryBody[0]).toEqual(["1. ORIGINAL CONTRACT SUM", "$100000.00"]);
    expect(summaryBody[1]).toEqual([
      "2. Net change by Change Orders",
      "$15000.00",
    ]);
    expect(summaryBody[7]).toEqual(["8. CURRENT PAYMENT DUE", "$25000.00"]);

    // Continuation sheet row
    const continuationBody = doc.content[5].table.body;
    expect(continuationBody).toHaveLength(2);
    expect(continuationBody[1]).toEqual([
      "Electrical Rough-In",
      "60000.00",
      "20000.00",
      "15000.00",
      "5000.00",
      "66.7%",
      "20000.00",
      "4000.00",
    ]);
  });

  it("falls back to contact person name and subcontractor contactName when company names are absent", async () => {
    vi.mocked(prisma.paymentApplication.findUnique).mockResolvedValueOnce(
      buildPayAppFixture({
        project: {
          name: "Harbor Point",
          tenant: { name: "Tenant GC Corp" },
          contacts: [{ company: null, name: "Sarah Owner" }],
        },
        subcontractor: {
          companyName: null,
          contactName: "John Contractor",
        },
      }) as any,
    );

    await generatePaymentApplicationPdf(payAppId, tenantId);

    const headerColumns = capturedDocDefinitions[0].content[1].columns;
    expect(headerColumns[0].text).toContain("TO OWNER: Sarah Owner");
    expect(headerColumns[1].text).toContain("FROM CONTRACTOR: John Contractor");
  });

  it("falls back to managing tenant name and finally standard defaults when metadata is absent", async () => {
    vi.mocked(prisma.paymentApplication.findUnique).mockResolvedValueOnce(
      buildPayAppFixture({
        project: {
          name: "Harbor Point",
          tenant: { name: "Pillar Builders Group" },
          contacts: [],
        },
        subcontractor: null,
      }) as any,
    );

    await generatePaymentApplicationPdf(payAppId, tenantId);
    let headerColumns = capturedDocDefinitions[0].content[1].columns;
    expect(headerColumns[0].text).toContain("TO OWNER: Pillar Builders Group");
    expect(headerColumns[1].text).toContain(
      "FROM CONTRACTOR: Pillar Builders Group",
    );

    vi.mocked(prisma.paymentApplication.findUnique).mockResolvedValueOnce(
      buildPayAppFixture({
        project: {
          name: "Harbor Point",
          tenant: null,
          contacts: null,
        },
        subcontractor: null,
      }) as any,
    );

    await generatePaymentApplicationPdf(payAppId, tenantId);
    headerColumns = capturedDocDefinitions[1].content[1].columns;
    expect(headerColumns[0].text).toContain("TO OWNER: Project Owner");
    expect(headerColumns[1].text).toContain(
      "FROM CONTRACTOR: General Contractor",
    );
  });
});
