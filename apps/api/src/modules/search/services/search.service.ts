import { prisma } from "@pillar/database";
import type {
  SearchEntityType,
  SearchResultDTO,
  SearchGroupedResultsDTO,
  SearchResponseDTO,
} from "@pillar/shared";
import { Role } from "@pillar/shared";
import { cacheService } from "@/plugins/cache.plugin.js";
import { logger } from "@/common/logger.js";

export const SEARCH_CACHE_TTL_SECONDS = 60;
export const SEARCH_DEFAULT_TIMEOUT_MS = 3500;
export const SEARCH_MAX_CONCURRENCY = 6;

/**
 * Execute tasks with bounded concurrency to prevent connection pool exhaustion.
 */
async function mapConcurrent<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let index = 0;
  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (index < items.length) {
        const i = index++;
        // eslint-disable-next-line security/detect-object-injection
        const item = items[i];
        if (item !== undefined) {
          // eslint-disable-next-line security/detect-object-injection
          results[i] = await fn(item);
        }
      }
    },
  );
  await Promise.all(workers);
  return results;
}

export const searchService = {
  /**
   * Universal Global Search across platform entity types with strict tenantId scoping,
   * multi-tenant Redis caching, aggregate query timeout, and bounded concurrency.
   */
  globalSearch: async (
    query: string,
    tenantId: string,
    options?: {
      type?: SearchEntityType | "all";
      limit?: number;
      timeoutMs?: number;
      skipCache?: boolean;
      userId?: string;
      userRole?: Role | string;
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
    const timeoutMs = options?.timeoutMs || SEARCH_DEFAULT_TIMEOUT_MS;

    const isAdmin =
      options?.userRole === Role.Owner || options?.userRole === Role.Admin;
    const userScope = isAdmin ? "admin" : options?.userId || "all";

    // 1. Redis Cache Lookup (tenant-isolated & user-partitioned cache key)
    const cacheKey = cacheService.generateListCacheKey("search", tenantId, {
      q: rawQuery.toLowerCase(),
      type,
      limit,
      userScope,
    });

    if (!options?.skipCache) {
      const cached = await cacheService.get<SearchResponseDTO>(cacheKey);
      if (cached) {
        return cached;
      }
    }

    // Resolve project access if caller is non-admin with a userId
    const isUserScoped = Boolean(options?.userId && !isAdmin);
    let allowedProjectIds: string[] = [];

    if (isUserScoped && options?.userId) {
      const [memberships, createdProjects] = await Promise.all([
        prisma.projectMember.findMany({
          where: {
            userId: options.userId,
            tenantId,
            deletedAt: null,
          },
          select: { projectId: true },
        }),
        prisma.project.findMany({
          where: {
            createdBy: options.userId,
            tenantId,
            deletedAt: null,
          },
          select: { id: true },
        }),
      ]);

      allowedProjectIds = Array.from(
        new Set([
          ...memberships.map((m) => m.projectId),
          ...createdProjects.map((p) => p.id),
        ]),
      );
    }

    const hasProjectAccess = !isUserScoped || allowedProjectIds.length > 0;

    const shouldQuery = (entityType: SearchEntityType) =>
      type === "all" || type === entityType;

    // Timeout signal for aggregate query bounding
    let isTimedOut = false;
    let timer: NodeJS.Timeout | undefined;
    const timeoutPromise = new Promise<{ isTimeout: true }>((resolve) => {
      timer = setTimeout(() => {
        isTimedOut = true;
        resolve({ isTimeout: true });
      }, timeoutMs);
    });

    const executeSafeQuery = async <T>(
      fn: () => Promise<T>,
      entityName: string,
    ): Promise<T | []> => {
      if (isTimedOut) {
        return [] as unknown as T;
      }
      try {
        const result = await Promise.race([fn(), timeoutPromise]);
        if (result && typeof result === "object" && "isTimeout" in result) {
          logger.warn(
            { tenantId, entity: entityName, timeoutMs },
            `Search query for entity '${entityName}' exceeded aggregate timeout (${timeoutMs}ms)`,
          );
          return [] as unknown as T;
        }
        return result as T;
      } catch (err) {
        logger.warn(
          { tenantId, entity: entityName, err },
          `Search query for entity '${entityName}' encountered an error`,
        );
        return [] as unknown as T;
      }
    };

    // Define individual queries
    const queryDefinitions: Array<{
      type: SearchEntityType;
      run: () => Promise<unknown[]>;
    }> = [
      {
        type: "project",
        run: () => {
          if (!shouldQuery("project") || !hasProjectAccess) {
            return Promise.resolve([]);
          }
          return executeSafeQuery(
            () =>
              prisma.project.findMany({
                where: {
                  tenantId,
                  deletedAt: null,
                  ...(isUserScoped ? { id: { in: allowedProjectIds } } : {}),
                  OR: [
                    { name: { contains: rawQuery, mode: "insensitive" } },
                    {
                      description: {
                        contains: rawQuery,
                        mode: "insensitive",
                      },
                    },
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
              }),
            "project",
          );
        },
      },
      {
        type: "task",
        run: () => {
          if (!shouldQuery("task") || !hasProjectAccess) {
            return Promise.resolve([]);
          }
          return executeSafeQuery(
            () =>
              prisma.task.findMany({
                where: {
                  tenantId,
                  deletedAt: null,
                  ...(isUserScoped
                    ? { projectId: { in: allowedProjectIds } }
                    : {}),
                  OR: [
                    { title: { contains: rawQuery, mode: "insensitive" } },
                    {
                      description: {
                        contains: rawQuery,
                        mode: "insensitive",
                      },
                    },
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
              }),
            "task",
          );
        },
      },
      {
        type: "user",
        run: () =>
          shouldQuery("user")
            ? executeSafeQuery(
                () =>
                  prisma.user.findMany({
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
                  }),
                "user",
              )
            : Promise.resolve([]),
      },
      {
        type: "rfi",
        run: () => {
          if (!shouldQuery("rfi") || !hasProjectAccess) {
            return Promise.resolve([]);
          }
          return executeSafeQuery(
            () =>
              prisma.rFI.findMany({
                where: {
                  tenantId,
                  deletedAt: null,
                  ...(isUserScoped
                    ? { projectId: { in: allowedProjectIds } }
                    : {}),
                  OR: [
                    {
                      subject: { contains: rawQuery, mode: "insensitive" },
                    },
                    {
                      question: { contains: rawQuery, mode: "insensitive" },
                    },
                    {
                      rfiNumber: {
                        contains: rawQuery,
                        mode: "insensitive",
                      },
                    },
                    {
                      location: { contains: rawQuery, mode: "insensitive" },
                    },
                    {
                      specSection: {
                        contains: rawQuery,
                        mode: "insensitive",
                      },
                    },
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
              }),
            "rfi",
          );
        },
      },
      {
        type: "submittal",
        run: () => {
          if (!shouldQuery("submittal") || !hasProjectAccess) {
            return Promise.resolve([]);
          }
          return executeSafeQuery(
            () =>
              prisma.submittal.findMany({
                where: {
                  tenantId,
                  deletedAt: null,
                  ...(isUserScoped
                    ? { projectId: { in: allowedProjectIds } }
                    : {}),
                  OR: [
                    { title: { contains: rawQuery, mode: "insensitive" } },
                    {
                      description: {
                        contains: rawQuery,
                        mode: "insensitive",
                      },
                    },
                    {
                      submittalNumber: {
                        contains: rawQuery,
                        mode: "insensitive",
                      },
                    },
                    {
                      specSection: {
                        contains: rawQuery,
                        mode: "insensitive",
                      },
                    },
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
              }),
            "submittal",
          );
        },
      },
      {
        type: "document",
        run: () => {
          if (!shouldQuery("document")) {
            return Promise.resolve([]);
          }
          const documentScopeFilter = isUserScoped
            ? hasProjectAccess
              ? {
                  OR: [
                    { projectId: null },
                    { projectId: { in: allowedProjectIds } },
                  ],
                }
              : { projectId: null }
            : null;

          return executeSafeQuery(
            () =>
              prisma.document.findMany({
                where: {
                  tenantId,
                  deletedAt: null,
                  AND: [
                    ...(documentScopeFilter ? [documentScopeFilter] : []),
                    {
                      OR: [
                        { name: { contains: rawQuery, mode: "insensitive" } },
                        { type: { contains: rawQuery, mode: "insensitive" } },
                      ],
                    },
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
              }),
            "document",
          );
        },
      },
      {
        type: "change_order",
        run: () => {
          if (!shouldQuery("change_order") || !hasProjectAccess) {
            return Promise.resolve([]);
          }
          return executeSafeQuery(
            () =>
              prisma.changeOrder.findMany({
                where: {
                  tenantId,
                  deletedAt: null,
                  ...(isUserScoped
                    ? { projectId: { in: allowedProjectIds } }
                    : {}),
                  OR: [
                    { title: { contains: rawQuery, mode: "insensitive" } },
                    {
                      description: {
                        contains: rawQuery,
                        mode: "insensitive",
                      },
                    },
                    { reason: { contains: rawQuery, mode: "insensitive" } },
                    {
                      coNumber: { contains: rawQuery, mode: "insensitive" },
                    },
                    {
                      specSection: {
                        contains: rawQuery,
                        mode: "insensitive",
                      },
                    },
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
              }),
            "change_order",
          );
        },
      },
      {
        type: "purchase_order",
        run: () => {
          if (!shouldQuery("purchase_order") || !hasProjectAccess) {
            return Promise.resolve([]);
          }
          return executeSafeQuery(
            () =>
              prisma.purchaseOrder.findMany({
                where: {
                  tenantId,
                  deletedAt: null,
                  ...(isUserScoped
                    ? { projectId: { in: allowedProjectIds } }
                    : {}),
                  OR: [
                    { title: { contains: rawQuery, mode: "insensitive" } },
                    {
                      description: {
                        contains: rawQuery,
                        mode: "insensitive",
                      },
                    },
                    {
                      poNumber: { contains: rawQuery, mode: "insensitive" },
                    },
                    {
                      vendorName: {
                        contains: rawQuery,
                        mode: "insensitive",
                      },
                    },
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
              }),
            "purchase_order",
          );
        },
      },
      {
        type: "vendor",
        run: () =>
          shouldQuery("vendor")
            ? executeSafeQuery(
                () =>
                  prisma.vendor.findMany({
                    where: {
                      tenantId,
                      deletedAt: null,
                      OR: [
                        {
                          companyName: {
                            contains: rawQuery,
                            mode: "insensitive",
                          },
                        },
                        {
                          contactName: {
                            contains: rawQuery,
                            mode: "insensitive",
                          },
                        },
                        { email: { contains: rawQuery, mode: "insensitive" } },
                        {
                          category: { contains: rawQuery, mode: "insensitive" },
                        },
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
                  }),
                "vendor",
              )
            : Promise.resolve([]),
      },
      {
        type: "subcontractor",
        run: () =>
          shouldQuery("subcontractor")
            ? executeSafeQuery(
                () =>
                  prisma.subcontractor.findMany({
                    where: {
                      tenantId,
                      deletedAt: null,
                      OR: [
                        {
                          companyName: {
                            contains: rawQuery,
                            mode: "insensitive",
                          },
                        },
                        {
                          contactName: {
                            contains: rawQuery,
                            mode: "insensitive",
                          },
                        },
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
                  }),
                "subcontractor",
              )
            : Promise.resolve([]),
      },
      {
        type: "equipment",
        run: () =>
          shouldQuery("equipment")
            ? executeSafeQuery(
                () =>
                  prisma.equipment.findMany({
                    where: {
                      tenantId,
                      deletedAt: null,
                      OR: [
                        { name: { contains: rawQuery, mode: "insensitive" } },
                        {
                          description: {
                            contains: rawQuery,
                            mode: "insensitive",
                          },
                        },
                        {
                          assetTag: { contains: rawQuery, mode: "insensitive" },
                        },
                        {
                          serialNumber: {
                            contains: rawQuery,
                            mode: "insensitive",
                          },
                        },
                        {
                          category: { contains: rawQuery, mode: "insensitive" },
                        },
                        {
                          manufacturer: {
                            contains: rawQuery,
                            mode: "insensitive",
                          },
                        },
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
                  }),
                "equipment",
              )
            : Promise.resolve([]),
      },
      {
        type: "daily_report",
        run: () => {
          if (!shouldQuery("daily_report") || !hasProjectAccess) {
            return Promise.resolve([]);
          }
          return executeSafeQuery(
            () =>
              prisma.dailyReport.findMany({
                where: {
                  tenantId,
                  deletedAt: null,
                  ...(isUserScoped
                    ? { projectId: { in: allowedProjectIds } }
                    : {}),
                  OR: [
                    {
                      workSummary: {
                        contains: rawQuery,
                        mode: "insensitive",
                      },
                    },
                    {
                      weather: { contains: rawQuery, mode: "insensitive" },
                    },
                    { issues: { contains: rawQuery, mode: "insensitive" } },
                    {
                      equipmentUsed: {
                        contains: rawQuery,
                        mode: "insensitive",
                      },
                    },
                    {
                      materialsUsed: {
                        contains: rawQuery,
                        mode: "insensitive",
                      },
                    },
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
              }),
            "daily_report",
          );
        },
      },
    ];

    let executedResults: unknown[][];
    try {
      if (type !== "all") {
        // Run only the single targeted query
        const target = queryDefinitions.find((q) => q.type === type);
        executedResults = target ? [await target.run()] : [[]];
      } else {
        // Run all queries with bounded concurrency to protect connection pool
        executedResults = await mapConcurrent(
          queryDefinitions,
          SEARCH_MAX_CONCURRENCY,
          (def) => def.run(),
        );
      }
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }

    // Extract typed arrays based on query execution mode
    const getResultForType = (entityType: SearchEntityType): unknown[] => {
      if (type !== "all") {
        return type === entityType ? executedResults[0] || [] : [];
      }
      const idx = queryDefinitions.findIndex((q) => q.type === entityType);
      // eslint-disable-next-line security/detect-object-injection
      return idx >= 0 ? executedResults[idx] || [] : [];
    };

    const projects = getResultForType("project") as Array<{
      id: string;
      name: string;
      description: string | null;
      status: string;
      city: string | null;
      state: string | null;
    }>;

    const tasks = getResultForType("task") as Array<{
      id: string;
      title: string;
      status: string;
      projectId: string;
      project: { name: string } | null;
    }>;

    const users = getResultForType("user") as Array<{
      id: string;
      name: string | null;
      email: string;
    }>;

    const rfis = getResultForType("rfi") as Array<{
      id: string;
      rfiNumber: string;
      subject: string;
      status: string;
      priority: string;
      projectId: string;
      project: { name: string } | null;
    }>;

    const submittals = getResultForType("submittal") as Array<{
      id: string;
      submittalNumber: string;
      title: string;
      status: string;
      projectId: string;
      project: { name: string } | null;
    }>;

    const documents = getResultForType("document") as Array<{
      id: string;
      name: string;
      type: string;
      projectId: string | null;
      project: { name: string } | null;
    }>;

    const changeOrders = getResultForType("change_order") as Array<{
      id: string;
      coNumber: string;
      title: string;
      status: string;
      projectId: string;
      project: { name: string } | null;
    }>;

    const purchaseOrders = getResultForType("purchase_order") as Array<{
      id: string;
      poNumber: string;
      title: string;
      vendorName: string | null;
      status: string;
      projectId: string;
      project: { name: string } | null;
    }>;

    const vendors = getResultForType("vendor") as Array<{
      id: string;
      companyName: string;
      contactName: string | null;
      category: string | null;
      riskCategory: string | null;
    }>;

    const subcontractors = getResultForType("subcontractor") as Array<{
      id: string;
      companyName: string;
      contactName: string | null;
      trade: string | null;
      isActive: boolean;
    }>;

    const equipment = getResultForType("equipment") as Array<{
      id: string;
      name: string;
      assetTag: string | null;
      category: string;
      status: string;
      currentProjectId: string | null;
    }>;

    const dailyReports = getResultForType("daily_report") as Array<{
      id: string;
      reportDate: Date | null;
      workSummary: string | null;
      weather: string | null;
      projectId: string | null;
      project: { name: string } | null;
    }>;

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
        projectId: dr.projectId || undefined,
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

    const responsePayload: SearchResponseDTO = {
      results,
      flatResults,
      total: flatResults.length,
    };

    // Store in Redis cache if not skipping cache
    if (!options?.skipCache) {
      await cacheService.set(
        cacheKey,
        responsePayload,
        SEARCH_CACHE_TTL_SECONDS,
      );
    }

    return responsePayload;
  },

  /**
   * Invalidate all cached searches for a tenant.
   */
  invalidateSearchCache: async (tenantId: string): Promise<void> => {
    await cacheService.invalidateByTenantAndPattern(tenantId, "*search*");
  },
};
