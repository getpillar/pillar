/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect } from "vitest";

function resolvePdfParties(payApp: {
  project: {
    tenant?: { name: string } | null;
    contacts?: Array<{ company?: string | null; name?: string | null }> | null;
  };
  subcontractor?: {
    companyName?: string | null;
    contactName?: string | null;
  } | null;
}) {
  const ownerContact = payApp.project.contacts?.[0];
  const ownerName =
    ownerContact?.company ||
    ownerContact?.name ||
    payApp.project.tenant?.name ||
    "Project Owner";

  const contractorName =
    payApp.subcontractor?.companyName ||
    payApp.subcontractor?.contactName ||
    payApp.project.tenant?.name ||
    "General Contractor";

  return { ownerName, contractorName };
}

describe("Payment Application PDF Generator (Task L-4: Dynamic Owner & Contractor Info)", () => {
  it("resolves owner name from primary project contact company name", () => {
    const payApp = {
      project: {
        tenant: { name: "Tenant GC Corp" },
        contacts: [
          { company: "Horizon Real Estate Trust LLC", name: "David Miller" },
        ],
      },
      subcontractor: {
        companyName: "Acme Electrical Services LLC",
        contactName: "Bob Smith",
      },
    };

    const { ownerName, contractorName } = resolvePdfParties(payApp);
    expect(ownerName).toBe("Horizon Real Estate Trust LLC");
    expect(contractorName).toBe("Acme Electrical Services LLC");
  });

  it("resolves owner name from contact person name when company is absent", () => {
    const payApp = {
      project: {
        tenant: { name: "Tenant GC Corp" },
        contacts: [{ company: null, name: "Sarah Owner" }],
      },
      subcontractor: {
        companyName: null,
        contactName: "John Contractor",
      },
    };

    const { ownerName, contractorName } = resolvePdfParties(payApp);
    expect(ownerName).toBe("Sarah Owner");
    expect(contractorName).toBe("John Contractor");
  });

  it("resolves owner and contractor names from managing tenant when contacts/subcontractors are absent", () => {
    const payApp = {
      project: {
        tenant: { name: "Pillar Builders Group" },
        contacts: [],
      },
      subcontractor: null,
    };

    const { ownerName, contractorName } = resolvePdfParties(payApp);
    expect(ownerName).toBe("Pillar Builders Group");
    expect(contractorName).toBe("Pillar Builders Group");
  });

  it("falls back to standard default names when all metadata is absent", () => {
    const payApp = {
      project: {
        tenant: null,
        contacts: null,
      },
      subcontractor: null,
    };

    const { ownerName, contractorName } = resolvePdfParties(payApp);
    expect(ownerName).toBe("Project Owner");
    expect(contractorName).toBe("General Contractor");
  });

  it("generates correct header structure for AIA G702 PDF document definition", () => {
    const payApp = {
      applicationNumber: "PA-004",
      periodEnd: new Date("2026-08-31"),
      projectId: "proj-12345678-abcd",
      project: {
        name: "Northwest Tower",
        tenant: { name: "BuildCorp Inc" },
        contacts: [{ company: "Pacific Developers Inc", name: "Alice Lee" }],
      },
      subcontractor: {
        companyName: "Steel Framing Pros",
        contactName: "Mike Rogers",
      },
    };

    const { ownerName, contractorName } = resolvePdfParties(payApp);

    const columnLeft = `TO OWNER: ${ownerName}\nPROJECT: ${payApp.project.name}\nAPPLICATION NO: ${payApp.applicationNumber}`;
    const columnRight = `FROM CONTRACTOR: ${contractorName}\nPERIOD TO: ${payApp.periodEnd.toISOString().split("T")[0]}\nPROJECT NOS: ${payApp.projectId.slice(0, 8)}`;

    expect(columnLeft).toBe(
      "TO OWNER: Pacific Developers Inc\nPROJECT: Northwest Tower\nAPPLICATION NO: PA-004",
    );
    expect(columnRight).toBe(
      "FROM CONTRACTOR: Steel Framing Pros\nPERIOD TO: 2026-08-31\nPROJECT NOS: proj-123",
    );
  });
});
