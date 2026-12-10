import process from "node:process";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding database...");

  // 1. Clear existing data to ensure idempotency
  // Financial, procurement, budget, compliance, and safety tables use ON DELETE RESTRICT
  // on Project/Tenant/Parent relations, so delete child records in leaf-to-parent order first.
  console.log("Cleaning up old data...");
  await prisma.vendorInvoiceLineItem.deleteMany({});
  await prisma.receivingDiscrepancy.deleteMany({});
  await prisma.vendorInvoice.deleteMany({});
  await prisma.purchaseOrderItem.deleteMany({});
  await prisma.purchaseOrder.deleteMany({});
  await prisma.paymentApplicationLineItem.deleteMany({});
  await prisma.paymentApplication.deleteMany({});
  await prisma.retainageRelease.deleteMany({});
  await prisma.retainageRecord.deleteMany({});
  await prisma.checkRunItem.deleteMany({});
  await prisma.checkRun.deleteMany({});
  await prisma.perDiemRecord.deleteMany({});
  await prisma.lienWaiver.deleteMany({});
  await prisma.financialLedgerRecord.deleteMany({});
  await prisma.expense.deleteMany({});
  await prisma.changeOrderItem.deleteMany({});
  await prisma.changeOrder.deleteMany({});
  await prisma.budgetTransfer.deleteMany({});
  await prisma.budgetItem.deleteMany({});
  await prisma.insuranceCertificate.deleteMany({});
  await prisma.toolBoxTalkAttendee.deleteMany({});
  await prisma.toolBoxTalk.deleteMany({});
  await prisma.safetyIncident.deleteMany({});
  await prisma.safetyRiskSnapshot.deleteMany({});
  await prisma.approvalRequestStep.deleteMany({});
  await prisma.approvalRequest.deleteMany({});
  await prisma.approvalMatrixStep.deleteMany({});
  await prisma.approvalMatrix.deleteMany({});
  await prisma.taxLine.deleteMany({});
  await prisma.taxProfile.deleteMany({});
  await prisma.tenant.deleteMany({});
  await prisma.user.deleteMany({});

  // 2. Create Tenant
  console.log("Creating Tenant...");
  const tenant = await prisma.tenant.create({
    data: {
      name: "Acme Construction Co.",
      slug: "acme",
      plan: "enterprise",
    },
  });

  // 3. Create Users
  console.log("Creating Users...");
  const adminUser = await prisma.user.create({
    data: {
      email: "admin@acme.com",
      name: "Admin User",
      passwordHash:
        "$argon2id$v=19$m=65536,t=3,p=4$6QQjDV3JN6lvguB8/0mIrw$UyBErA3gp6C95EKo6LI5EayRAeByQYgYKmNjVTfJ39A", // Hash for 'password123'
      memberships: {
        create: {
          tenantId: tenant.id,
          role: "owner",
        },
      },
    },
  });

  const pmUser = await prisma.user.create({
    data: {
      email: "pm@acme.com",
      name: "Project Manager",
      memberships: {
        create: {
          tenantId: tenant.id,
          role: "manager",
        },
      },
    },
  });

  // 4. Create Subcontractors
  console.log("Creating Subcontractors...");
  const sub1 = await prisma.subcontractor.create({
    data: {
      tenantId: tenant.id,
      companyName: "Solid Foundations LLC",
      contactName: "John Doe",
      email: "john@solidfoundations.com",
      trade: "Concrete & Foundation",
      rating: 4.8,
      isActive: true,
      insuranceCertificates: {
        create: {
          tenantId: tenant.id,
          certificateType: "general_liability",
          policyNumber: "GL-10001",
          insurer: "Builders Mutual",
          effectiveDate: new Date(),
          expirationDate: new Date(
            new Date().setFullYear(new Date().getFullYear() + 1),
          ),
        },
      },
    },
  });

  const sub2 = await prisma.subcontractor.create({
    data: {
      tenantId: tenant.id,
      companyName: "Apex Framing Co.",
      contactName: "Jane Smith",
      email: "jane@apexframing.com",
      trade: "Structural Framing",
      rating: 4.5,
      isActive: true,
    },
  });

  // 5. Create Projects
  console.log("Creating Projects...");
  const activeProject = await prisma.project.create({
    data: {
      tenantId: tenant.id,
      name: "Downtown Commercial Tower",
      description:
        "A 40-story commercial office building in the downtown area.",
      projectType: "commercial",
      status: "active",
      budget: 150000000.0,
      createdBy: adminUser.id,
      startDate: new Date("2023-01-15"),
      estimatedEnd: new Date("2025-06-30"),
    },
  });

  await prisma.project.create({
    data: {
      tenantId: tenant.id,
      name: "Riverside Residential Complex",
      description: "Multi-family residential complex with 200 units.",
      projectType: "residential",
      status: "planning",
      budget: 45000000.0,
      createdBy: pmUser.id,
    },
  });

  // 6. Create Budget Items (Active Project)
  console.log("Creating Budget Items...");
  const budgetSiteWork = await prisma.budgetItem.create({
    data: {
      tenantId: tenant.id,
      projectId: activeProject.id,
      category: "Site Work",
      description: "Clearing, grading, and excavation",
      estimatedCost: 5000000.0,
      actualCost: 4500000.0,
      status: "in_progress",
    },
  });

  await prisma.budgetItem.create({
    data: {
      tenantId: tenant.id,
      projectId: activeProject.id,
      category: "Foundation",
      description: "Concrete footings and foundation walls",
      estimatedCost: 12000000.0,
      actualCost: 8000000.0,
      status: "in_progress",
    },
  });

  await prisma.budgetItem.create({
    data: {
      tenantId: tenant.id,
      projectId: activeProject.id,
      category: "Framing",
      description: "Structural steel framing",
      estimatedCost: 25000000.0,
      actualCost: 500000.0,
      status: "pending",
    },
  });

  // 7. Create Tasks (Gantt Data)
  console.log("Creating Tasks...");
  const taskExcavation = await prisma.task.create({
    data: {
      tenantId: tenant.id,
      projectId: activeProject.id,
      title: "Site Excavation",
      description: "Excavate site to foundation depth",
      status: "completed",
      progressPercent: 100,
      assignedTo: pmUser.id,
      subcontractorId: sub1.id,
      startDate: new Date("2023-02-01"),
      dueDate: new Date("2023-03-15"),
    },
  });

  const taskFoundation = await prisma.task.create({
    data: {
      tenantId: tenant.id,
      projectId: activeProject.id,
      title: "Pour Foundation",
      description: "Install rebar and pour concrete foundation",
      status: "in_progress",
      progressPercent: 65,
      assignedTo: pmUser.id,
      subcontractorId: sub1.id,
      startDate: new Date("2023-03-20"),
      dueDate: new Date("2023-06-30"),
      dependsOn: [taskExcavation.id],
    },
  });

  await prisma.task.create({
    data: {
      tenantId: tenant.id,
      projectId: activeProject.id,
      title: "Erect Structural Steel",
      description: "Erect steel columns and beams for levels 1-10",
      status: "pending",
      progressPercent: 0,
      assignedTo: pmUser.id,
      subcontractorId: sub2.id,
      startDate: new Date("2023-07-01"),
      dueDate: new Date("2023-12-15"),
      dependsOn: [taskFoundation.id],
    },
  });

  // 8. Create Expenses
  console.log("Creating Expenses...");
  await prisma.expense.create({
    data: {
      tenantId: tenant.id,
      projectId: activeProject.id,
      budgetItemId: budgetSiteWork.id,
      amount: 150000.0,
      vendor: "Caterpillar Rentals",
      description: "Excavator rental for month 1",
      category: "Equipment",
      expenseDate: new Date("2023-02-15"),
      status: "approved",
      approvedBy: adminUser.id,
      createdBy: pmUser.id,
    },
  });

  // 9. Create Daily Report
  console.log("Creating Daily Reports...");
  const today = new Date();
  await prisma.dailyReport.create({
    data: {
      tenantId: tenant.id,
      projectId: activeProject.id,
      reportDate: today,
      weather: "Sunny",
      temperature: 75,
      humidity: 45,
      workSummary:
        "Continued pouring concrete for north sector footings. Rebar installation proceeding well.",
      workersCount: 45,
      equipmentUsed: "2x Excavators, 1x Crane, 4x Concrete Trucks",
      supervisorSignOff: true,
      signedOffBy: pmUser.id,
      signedOffAt: today,
      createdBy: pmUser.id,
    },
  });

  // 10. Create RFIs
  console.log("Creating RFIs...");
  await prisma.rFI.create({
    data: {
      tenantId: tenant.id,
      projectId: activeProject.id,
      rfiNumber: "RFI-001",
      subject: "Clarification on Foundation Rebar Spacing",
      question:
        "Structural drawings page S-2.1 shows 12 inch spacing, but specs say 10 inch. Please clarify.",
      status: "open",
      priority: "high",
      dateRequired: new Date(new Date().setDate(new Date().getDate() + 3)), // Due in 3 days
      createdBy: pmUser.id,
      assignedToId: adminUser.id,
    },
  });

  // 11. Create Change Orders
  console.log("Creating Change Orders...");
  await prisma.changeOrder.create({
    data: {
      tenantId: tenant.id,
      projectId: activeProject.id,
      coNumber: "CO-001",
      title: "Additional Rock Excavation",
      description:
        "Encountered unexpected bedrock during excavation. Requires additional drilling and blasting.",
      status: "approved",
      estimatedCost: 250000.0,
      approvedCost: 250000.0,
      scheduleDays: 10,
      requestedBy: pmUser.id,
      approvedById: adminUser.id,
      approvedAt: new Date("2023-03-01"),
      items: {
        create: {
          tenantId: tenant.id,
          budgetItemId: budgetSiteWork.id,
          description: "Rock blasting and removal",
          category: "subcontractor",
          quantity: 1,
          unitCost: 250000.0,
          totalCost: 250000.0,
        },
      },
    },
  });

  // 12. Create Project Update
  console.log("Creating Project Updates...");
  await prisma.projectUpdate.create({
    data: {
      tenantId: tenant.id,
      projectId: activeProject.id,
      title: "Foundation Milestone Reached",
      body: "We have successfully completed 50% of the foundation pour ahead of schedule.",
      audience: "internal",
      createdBy: pmUser.id,
    },
  });

  // 13. Create Safety Incident
  console.log("Creating Safety Incidents...");
  await prisma.safetyIncident.create({
    data: {
      tenantId: tenant.id,
      projectId: activeProject.id,
      incidentNumber: "INC-001",
      title: "Minor slip on wet concrete",
      description:
        "Worker slipped while walking near the wash area. No injuries reported.",
      incidentType: "near_miss",
      incidentDate: new Date(),
      severity: "low",
      status: "closed",
      location: "North Sector Washout",
      reportedBy: pmUser.id,
    },
  });

  // 14. Create Equipment
  console.log("Creating Equipment...");
  await prisma.equipment.create({
    data: {
      tenantId: tenant.id,
      currentProjectId: activeProject.id,
      name: "Tower Crane T1",
      category: "heavy_equipment",
      status: "active",
      assetTag: "CRN-01",
      manufacturer: "Liebherr",
      model: "316 EC-H 12",
    },
  });

  // Seed Plan Entitlements & Subscription
  console.log("Seeding Plan Entitlements & Subscription...");
  await prisma.planEntitlement.deleteMany({});

  const baselineEntitlements = [
    // STARTER (3 seats, core PM, no AI)
    {
      planTier: "STARTER" as const,
      featureKey: "pillar_ai",
      isEnabled: false,
      limitValue: 0,
    },
    {
      planTier: "STARTER" as const,
      featureKey: "bim_viewer",
      isEnabled: false,
      limitValue: 0,
    },
    {
      planTier: "STARTER" as const,
      featureKey: "erp_sync",
      isEnabled: false,
      limitValue: 0,
    },
    {
      planTier: "STARTER" as const,
      featureKey: "custom_reports",
      isEnabled: false,
      limitValue: 0,
    },
    {
      planTier: "STARTER" as const,
      featureKey: "sso",
      isEnabled: false,
      limitValue: 0,
    },

    // PROFESSIONAL (15 seats, full PM + AI standard 2M tokens)
    {
      planTier: "PROFESSIONAL" as const,
      featureKey: "pillar_ai",
      isEnabled: true,
      limitValue: 2_000_000,
    },
    {
      planTier: "PROFESSIONAL" as const,
      featureKey: "bim_viewer",
      isEnabled: true,
      limitValue: 10,
    },
    {
      planTier: "PROFESSIONAL" as const,
      featureKey: "erp_sync",
      isEnabled: false,
      limitValue: 0,
    },
    {
      planTier: "PROFESSIONAL" as const,
      featureKey: "custom_reports",
      isEnabled: true,
      limitValue: null,
    },
    {
      planTier: "PROFESSIONAL" as const,
      featureKey: "sso",
      isEnabled: false,
      limitValue: 0,
    },

    // ENTERPRISE (Unlimited seats, custom AI 25M tokens, SSO, dedicated)
    {
      planTier: "ENTERPRISE" as const,
      featureKey: "pillar_ai",
      isEnabled: true,
      limitValue: 25_000_000,
    },
    {
      planTier: "ENTERPRISE" as const,
      featureKey: "bim_viewer",
      isEnabled: true,
      limitValue: null,
    },
    {
      planTier: "ENTERPRISE" as const,
      featureKey: "erp_sync",
      isEnabled: true,
      limitValue: null,
    },
    {
      planTier: "ENTERPRISE" as const,
      featureKey: "custom_reports",
      isEnabled: true,
      limitValue: null,
    },
    {
      planTier: "ENTERPRISE" as const,
      featureKey: "sso",
      isEnabled: true,
      limitValue: null,
    },
  ];

  for (const entitlement of baselineEntitlements) {
    await prisma.planEntitlement.upsert({
      where: {
        planTier_featureKey: {
          planTier: entitlement.planTier,
          featureKey: entitlement.featureKey,
        },
      },
      create: entitlement,
      update: entitlement,
    });
  }

  const periodStart = new Date();
  const periodEnd = new Date(
    new Date().setFullYear(periodStart.getFullYear() + 1),
  );
  await prisma.subscription.upsert({
    where: { tenantId: tenant.id },
    create: {
      tenantId: tenant.id,
      stripeCustomerId: "cus_demo_acme_enterprise_123",
      stripeSubscriptionId: "sub_demo_acme_enterprise_123",
      stripePriceId: "price_enterprise_annual",
      planTier: "ENTERPRISE",
      status: "ACTIVE",
      seatLimit: 100,
      currentPeriodStart: periodStart,
      currentPeriodEnd: periodEnd,
      cancelAtPeriodEnd: false,
    },
    update: {},
  });

  console.log("Seeding completed successfully!");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
