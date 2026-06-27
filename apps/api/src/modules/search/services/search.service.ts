import { prisma } from "@pillar/database";

export const searchService = {
  /**
   * Performs a global Full-Text Search across multiple entities.
   * Leverages Prisma's `search` parameter (which uses Postgres tsvector/tsquery under the hood)
   * for highly efficient text matching and stemming.
   */
  async globalSearch(query: string, tenantId: string) {
    // Convert generic string query into a tsquery friendly format (words joined by &)
    // E.g., "concrete pour" -> "concrete & pour"
    const tsQuery = query
      .trim()
      .split(/\s+/)
      .filter((w) => w.length > 0)
      .join(" & ");

    if (!tsQuery) {
      return {
        projects: [],
        tasks: [],
        users: [],
      };
    }

    // Execute FTS queries in parallel
    const [projects, tasks, users] = await Promise.all([
      // 1. Projects
      prisma.project.findMany({
        where: {
          tenantId,
          OR: [
            { name: { search: tsQuery } },
            { description: { search: tsQuery } },
            // Fallback to contains for partial substring matches where FTS stemming might miss
            { name: { contains: query, mode: "insensitive" } },
          ],
        },
        select: {
          id: true,
          name: true,
          description: true,
          status: true,
        },
        take: 10,
      }),

      // 2. Tasks
      prisma.task.findMany({
        where: {
          tenantId,
          OR: [
            { title: { search: tsQuery } },
            { description: { search: tsQuery } },
            { title: { contains: query, mode: "insensitive" } },
          ],
        },
        select: {
          id: true,
          title: true,
          status: true,
          project: {
            select: { name: true },
          },
        },
        take: 10,
      }),

      // Users (Tenant isolated)
      prisma.user.findMany({
        where: {
          memberships: { some: { tenantId } },
          OR: [
            { name: { search: tsQuery } },
            { email: { search: tsQuery } },
            { name: { contains: query, mode: "insensitive" } },
            { email: { contains: query, mode: "insensitive" } },
          ],
        },
        select: {
          id: true,
          name: true,
          email: true,
        },
        take: 10,
      }),
    ]);

    // Format results to a standardized schema for the Command Palette
    const formattedProjects = projects.map((p) => ({
      id: p.id,
      type: "project" as const,
      title: p.name,
      subtitle: p.description?.substring(0, 100) || "No description",
      badge: p.status,
      href: `/projects/${p.id}`,
    }));

    const formattedTasks = tasks.map((t) => ({
      id: t.id,
      type: "task" as const,
      title: t.title,
      subtitle: t.project?.name ? `Project: ${t.project.name}` : "",
      badge: t.status,
      href: `/tasks?selected=${t.id}`,
    }));

    const formattedUsers = users.map((u) => ({
      id: u.id,
      type: "user" as const,
      title: u.name || u.email,
      subtitle: u.email,
      badge: "Member",
      href: `/settings/team?user=${u.id}`, // Example route
    }));

    return {
      results: {
        projects: formattedProjects,
        tasks: formattedTasks,
        users: formattedUsers,
      },
      // Flat list for easy rendering in the combobox if desired
      flatResults: [...formattedProjects, ...formattedTasks, ...formattedUsers],
      total: projects.length + tasks.length + users.length,
    };
  },
};
