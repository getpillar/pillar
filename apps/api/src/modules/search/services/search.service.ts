import { prisma } from "@pillar/database";
import type {
  SearchEntityType,
  SearchResultDTO,
  SearchGroupedResultsDTO,
  SearchResponseDTO,
} from "@pillar/shared";

export const searchService = {
  /**
   * Universal Global Search across all 12 platform entity types with strict tenantId scoping.
   * Uses case-insensitive substring matching for optimal accuracy across text and code fields.
   */
  globalSearch: async (
    query: string,
    tenantId: string,
    options?: {
      type?: SearchEntityType | "all";
      limit?: number;
    },
  ): Promise<SearchResponseDTO> => {
    const rawQuery = (query || "").trim();
    if (!rawQuery) {
      return {
        results: {
          projects: [],
          tasks: [],
          users: [],
          rfis: [],
          submittals: [],
          documents: [],
          changeOrders: [],
          purchaseOrders: [],
          vendors: [],
          subcontractors: [],
          equipment: [],
          dailyReports: [],
        },
        flatResults: [],
        total: 0,
      };
    }

    const type = options?.type || "all";
    const limit = options?.limit && options.limit > 0 ? options.limit : 8;

    const shouldQuery = (entityType: SearchEntityType) =>
      type === "all" || type === entityType;

    // Parallel entity queries with strict tenantId scoping and schema-accurate filters
    const [
      projects,
      tasks,
      users,
      rfis,
      submittals,
      documents,
      changeOrders,
      purchaseOrders,
      vendors,
      subcontractors,
      equipment,
      dailyReports,
    ] = await Promise.all([
      // 1. Projects (model: Project, has deletedAt)
      shouldQuery("project")
        ? prisma.project.findMany({
            where: {
              tenantId,
              deletedAt: null,
              OR: [
                { name: { contains: rawQuery, mode: "insensitive" } },
                { description: { contains: rawQuery, mode: "insensitive" } },
                { city: { contains: rawQuery, mode: "insensitive" } },
                { state: { contains: rawQuery, mode: "insensitive" } },
              ],
            },
            select: {
              id: true,
              name: true,
              description: true,
              status: true,
              city: true,
              state: true,
            },
            take: limit,
          })
        : Promise.resolve([]),

      // 2. Tasks (model: Task, has deletedAt)
      shouldQuery("task")
        ? prisma.task.findMany({
            where: {
              tenantId,
              deletedAt: null,
              OR: [
                { title: { contains: rawQuery, mode: "insensitive" } },
                { description: { contains: rawQuery, mode: "insensitive" } },
              ],
            },
            select: {
              id: true,
              title: true,
              status: true,
              projectId: true,
              project: { select: { name: true } },
            },
            take: limit,
          })
        : Promise.resolve([]),

      // 3. Users / Members (model: User, scoped via memberships)
      shouldQuery("user")
        ? prisma.user.findMany({
            where: {
              memberships: { some: { tenantId } },
              OR: [
                { name: { contains: rawQuery, mode: "insensitive" } },
                { email: { contains: rawQuery, mode: "insensitive" } },
                { phone: { contains: rawQuery, mode: "insensitive" } },
              ],
            },
            select: {
              id: true,
              name: true,
              email: true,
            },
            take: limit,
          })
        : Promise.resolve([]),

      // 4. RFIs (model: RFI, has deletedAt)
      shouldQuery("rfi")
        ? prisma.rFI.findMany({
            where: {
              tenantId,
              deletedAt: null,
              OR: [
                { subject: { contains: rawQuery, mode: "insensitive" } },
                { question: { contains: rawQuery, mode: "insensitive" } },
                { rfiNumber: { contains: rawQuery, mode: "insensitive" } },
                { location: { contains: rawQuery, mode: "insensitive" } },
                { specSection: { contains: rawQuery, mode: "insensitive" } },
              ],
            },
            select: {
              id: true,
              rfiNumber: true,
              subject: true,
              status: true,
              priority: true,
              projectId: true,
              project: { select: { name: true } },
            },
            take: limit,
          })
        : Promise.resolve([]),

      // 5. Submittals (model: Submittal, NO deletedAt in schema)
      shouldQuery("submittal")
        ? prisma.submittal.findMany({
            where: {
              tenantId,
              OR: [
                { title: { contains: rawQuery, mode: "insensitive" } },
                { description: { contains: rawQuery, mode: "insensitive" } },
                {
                  submittalNumber: { contains: rawQuery, mode: "insensitive" },
                },
                { specSection: { contains: rawQuery, mode: "insensitive" } },
              ],
            },
            select: {
              id: true,
              submittalNumber: true,
              title: true,
              status: true,
              projectId: true,
              project: { select: { name: true } },
            },
            take: limit,
          })
        : Promise.resolve([]),

      // 6. Documents (model: Document, has deletedAt)
      shouldQuery("document")
        ? prisma.document.findMany({
            where: {
              tenantId,
              deletedAt: null,
              OR: [
                { name: { contains: rawQuery, mode: "insensitive" } },
                { type: { contains: rawQuery, mode: "insensitive" } },
              ],
            },
            select: {
              id: true,
              name: true,
              type: true,
              projectId: true,
              project: { select: { name: true } },
            },
            take: limit,
          })
        : Promise.resolve([]),

      // 7. Change Orders (model: ChangeOrder, has deletedAt)
      shouldQuery("change_order")
        ? prisma.changeOrder.findMany({
            where: {
              tenantId,
              deletedAt: null,
              OR: [
                { title: { contains: rawQuery, mode: "insensitive" } },
                { description: { contains: rawQuery, mode: "insensitive" } },
                { reason: { contains: rawQuery, mode: "insensitive" } },
                { coNumber: { contains: rawQuery, mode: "insensitive" } },
                { specSection: { contains: rawQuery, mode: "insensitive" } },
              ],
            },
            select: {
              id: true,
              coNumber: true,
              title: true,
              status: true,
              projectId: true,
              project: { select: { name: true } },
            },
            take: limit,
          })
        : Promise.resolve([]),

      // 8. Purchase Orders (model: PurchaseOrder, has deletedAt)
      shouldQuery("purchase_order")
        ? prisma.purchaseOrder.findMany({
            where: {
              tenantId,
              deletedAt: null,
              OR: [
                { title: { contains: rawQuery, mode: "insensitive" } },
                { description: { contains: rawQuery, mode: "insensitive" } },
                { poNumber: { contains: rawQuery, mode: "insensitive" } },
                { vendorName: { contains: rawQuery, mode: "insensitive" } },
              ],
            },
            select: {
              id: true,
              poNumber: true,
              title: true,
              vendorName: true,
              status: true,
              projectId: true,
              project: { select: { name: true } },
            },
            take: limit,
          })
        : Promise.resolve([]),

      // 9. Vendors (model: Vendor, has deletedAt)
      shouldQuery("vendor")
        ? prisma.vendor.findMany({
            where: {
              tenantId,
              deletedAt: null,
              OR: [
                { companyName: { contains: rawQuery, mode: "insensitive" } },
                { contactName: { contains: rawQuery, mode: "insensitive" } },
                { email: { contains: rawQuery, mode: "insensitive" } },
                { category: { contains: rawQuery, mode: "insensitive" } },
              ],
            },
            select: {
              id: true,
              companyName: true,
              contactName: true,
              category: true,
              riskCategory: true,
            },
            take: limit,
          })
        : Promise.resolve([]),

      // 10. Subcontractors (model: Subcontractor, has deletedAt)
      shouldQuery("subcontractor")
        ? prisma.subcontractor.findMany({
            where: {
              tenantId,
              deletedAt: null,
              OR: [
                { companyName: { contains: rawQuery, mode: "insensitive" } },
                { contactName: { contains: rawQuery, mode: "insensitive" } },
                { email: { contains: rawQuery, mode: "insensitive" } },
                { trade: { contains: rawQuery, mode: "insensitive" } },
              ],
            },
            select: {
              id: true,
              companyName: true,
              contactName: true,
              trade: true,
              isActive: true,
            },
            take: limit,
          })
        : Promise.resolve([]),

      // 11. Equipment (model: Equipment, NO deletedAt in schema)
      shouldQuery("equipment")
        ? prisma.equipment.findMany({
            where: {
              tenantId,
              OR: [
                { name: { contains: rawQuery, mode: "insensitive" } },
                { description: { contains: rawQuery, mode: "insensitive" } },
                { assetTag: { contains: rawQuery, mode: "insensitive" } },
                { serialNumber: { contains: rawQuery, mode: "insensitive" } },
                { category: { contains: rawQuery, mode: "insensitive" } },
                { manufacturer: { contains: rawQuery, mode: "insensitive" } },
                { model: { contains: rawQuery, mode: "insensitive" } },
              ],
            },
            select: {
              id: true,
              name: true,
              assetTag: true,
              category: true,
              status: true,
              currentProjectId: true,
            },
            take: limit,
          })
        : Promise.resolve([]),

      // 12. Daily Reports (model: DailyReport, has deletedAt)
      shouldQuery("daily_report")
        ? prisma.dailyReport.findMany({
            where: {
              tenantId,
              deletedAt: null,
              OR: [
                { workSummary: { contains: rawQuery, mode: "insensitive" } },
                { weather: { contains: rawQuery, mode: "insensitive" } },
                { issues: { contains: rawQuery, mode: "insensitive" } },
                { equipmentUsed: { contains: rawQuery, mode: "insensitive" } },
                { materialsUsed: { contains: rawQuery, mode: "insensitive" } },
              ],
            },
            select: {
              id: true,
              reportDate: true,
              workSummary: true,
              weather: true,
              projectId: true,
              project: { select: { name: true } },
            },
            take: limit,
          })
        : Promise.resolve([]),
    ]);

    // Format results to a standardized DTO schema for the Command Palette and Global Search
    const formattedProjects: SearchResultDTO[] = projects.map((p) => ({
      id: p.id,
      type: "project",
      title: p.name,
      subtitle:
        p.city && p.state
          ? `${p.city}, ${p.state}${p.description ? ` • ${p.description.substring(0, 70)}` : ""}`
          : p.description?.substring(0, 100) || "Project",
      badge: p.status,
      href: `/projects/${p.id}`,
    }));

    const formattedTasks: SearchResultDTO[] = tasks.map((t) => ({
      id: t.id,
      type: "task",
      title: t.title,
      subtitle: t.project?.name ? `Project: ${t.project.name}` : "Task",
      badge: t.status,
      href: `/tasks?selected=${t.id}`,
      projectId: t.projectId,
      projectName: t.project?.name,
    }));

    const formattedUsers: SearchResultDTO[] = users.map((u) => ({
      id: u.id,
      type: "user",
      title: u.name || u.email,
      subtitle: u.email,
      badge: "Team Member",
      href: `/settings/team?user=${u.id}`,
    }));

    const formattedRfis: SearchResultDTO[] = rfis.map((r) => ({
      id: r.id,
      type: "rfi",
      title: `${r.rfiNumber}: ${r.subject}`,
      subtitle: r.project?.name ? `Project: ${r.project.name}` : "RFI",
      badge: r.status,
      href: `/projects/${r.projectId}/rfis/${r.id}`,
      projectId: r.projectId,
      projectName: r.project?.name,
    }));

    const formattedSubmittals: SearchResultDTO[] = submittals.map((s) => ({
      id: s.id,
      type: "submittal",
      title: `${s.submittalNumber}: ${s.title}`,
      subtitle: s.project?.name ? `Project: ${s.project.name}` : "Submittal",
      badge: s.status,
      href: `/projects/${s.projectId}/submittals/${s.id}`,
      projectId: s.projectId,
      projectName: s.project?.name,
    }));

    const formattedDocuments: SearchResultDTO[] = documents.map((d) => ({
      id: d.id,
      type: "document",
      title: d.name,
      subtitle: d.project?.name
        ? `Project: ${d.project.name}`
        : "Global Document",
      badge: d.type,
      href: d.projectId ? `/projects/${d.projectId}/documents` : "/documents",
      projectId: d.projectId || undefined,
      projectName: d.project?.name,
    }));

    const formattedChangeOrders: SearchResultDTO[] = changeOrders.map((co) => ({
      id: co.id,
      type: "change_order",
      title: `${co.coNumber}: ${co.title}`,
      subtitle: co.project?.name
        ? `Project: ${co.project.name}`
        : "Change Order",
      badge: co.status,
      href: `/projects/${co.projectId}/change-orders`,
      projectId: co.projectId,
      projectName: co.project?.name,
    }));

    const formattedPurchaseOrders: SearchResultDTO[] = purchaseOrders.map(
      (po) => ({
        id: po.id,
        type: "purchase_order",
        title: `${po.poNumber}: ${po.title}`,
        subtitle: po.vendorName
          ? `Vendor: ${po.vendorName}${po.project?.name ? ` • Project: ${po.project.name}` : ""}`
          : po.project?.name
            ? `Project: ${po.project.name}`
            : "Purchase Order",
        badge: po.status,
        href: `/projects/${po.projectId}/purchase-orders/${po.id}`,
        projectId: po.projectId,
        projectName: po.project?.name,
      }),
    );

    const formattedVendors: SearchResultDTO[] = vendors.map((v) => ({
      id: v.id,
      type: "vendor",
      title: v.companyName,
      subtitle: v.contactName
        ? `Contact: ${v.contactName}${v.category ? ` • ${v.category}` : ""}`
        : v.category || "Supplier Vendor",
      badge: v.riskCategory ? `Risk: ${v.riskCategory}` : "Vendor",
      href: `/vendors`,
    }));

    const formattedSubcontractors: SearchResultDTO[] = subcontractors.map(
      (sc) => ({
        id: sc.id,
        type: "subcontractor",
        title: sc.companyName,
        subtitle: sc.trade ? `Trade: ${sc.trade}` : "Contractor",
        badge: sc.isActive ? "Active" : "Inactive",
        href: `/subcontractors/${sc.id}`,
      }),
    );

    const formattedEquipment: SearchResultDTO[] = equipment.map((eq) => ({
      id: eq.id,
      type: "equipment",
      title: eq.name,
      subtitle: eq.assetTag
        ? `Tag: ${eq.assetTag} • Category: ${eq.category}`
        : eq.category,
      badge: eq.status,
      href: `/equipment/${eq.id}`,
    }));

    const formattedDailyReports: SearchResultDTO[] = dailyReports.map((dr) => {
      const dateStr = dr.reportDate
        ? new Date(dr.reportDate).toLocaleDateString()
        : "";
      return {
        id: dr.id,
        type: "daily_report",
        title: `Daily Report (${dateStr})`,
        subtitle: dr.workSummary
          ? dr.workSummary.substring(0, 90)
          : dr.project?.name
            ? `Project: ${dr.project.name}`
            : "Daily Log",
        badge: dr.weather || "Report",
        href: dr.projectId
          ? `/daily-reports?project=${dr.projectId}`
          : "/daily-reports",
        projectId: dr.projectId,
        projectName: dr.project?.name,
      };
    });

    const results: SearchGroupedResultsDTO = {
      projects: formattedProjects,
      tasks: formattedTasks,
      users: formattedUsers,
      rfis: formattedRfis,
      submittals: formattedSubmittals,
      documents: formattedDocuments,
      changeOrders: formattedChangeOrders,
      purchaseOrders: formattedPurchaseOrders,
      vendors: formattedVendors,
      subcontractors: formattedSubcontractors,
      equipment: formattedEquipment,
      dailyReports: formattedDailyReports,
    };

    const flatResults: SearchResultDTO[] = [
      ...formattedProjects,
      ...formattedTasks,
      ...formattedRfis,
      ...formattedSubmittals,
      ...formattedChangeOrders,
      ...formattedPurchaseOrders,
      ...formattedDocuments,
      ...formattedVendors,
      ...formattedSubcontractors,
      ...formattedEquipment,
      ...formattedDailyReports,
      ...formattedUsers,
    ];

    return {
      results,
      flatResults,
      total: flatResults.length,
    };
  },
};
