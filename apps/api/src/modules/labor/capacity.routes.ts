import type { FastifyPluginAsync } from "fastify";
import { capacityQuerySchema } from "@buildtrack/shared";

export const capacityRoutes: FastifyPluginAsync = async (fastify) => {
  // Aggregated capacity view
  fastify.get("/summary", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const query = capacityQuerySchema.parse(request.query);
    const startDate = new Date(query.startDate);
    const endDate = new Date(query.endDate);

    const workersWhere: Record<string, unknown> = { tenantId, isActive: true };
    if (query.trade) {
      workersWhere.trade = query.trade;
    }

    // Get all matching workers to calculate total available capacity
    const workers = await fastify.prisma.worker.findMany({
      where: workersWhere,
    });

    const totalWorkers = workers.length;
    // Rough estimate: available hours = workers * maxHoursPerWeek / 5 * (days in range)
    // We'll calculate it per day for better accuracy if needed, but let's do a simple aggregate for the range.
    
    // Get shifts in the date range
    const shiftWhere: Record<string, unknown> = {
      tenantId,
      shiftDate: {
        gte: startDate,
        lte: endDate,
      },
      status: { notIn: ["cancelled"] },
    };

    if (query.projectId) {
      shiftWhere.projectId = query.projectId;
    }
    
    // If trade filter is applied, we only want shifts for those workers
    if (query.trade) {
      shiftWhere.workerId = { in: workers.map(w => w.id) };
    }

    const shifts = await fastify.prisma.shiftAssignment.findMany({
      where: shiftWhere,
      include: {
        project: { select: { id: true, name: true } },
      }
    });

    // Aggregate shifts by date and project
    const projectsMap = new Map<string, { projectId: string; projectName: string; workersAssigned: Set<string>; hoursScheduled: number }>();
    let totalHoursScheduled = 0;

    for (const shift of shifts) {
      totalHoursScheduled += Number(shift.hoursScheduled);
      
      const projectId = shift.projectId;
      let projectData = projectsMap.get(projectId);
      if (!projectData) {
        projectData = {
          projectId,
          projectName: shift.project.name,
          workersAssigned: new Set<string>(),
          hoursScheduled: 0,
        };
        projectsMap.set(projectId, projectData);
      }
      
      projectData.workersAssigned.add(shift.workerId);
      projectData.hoursScheduled += Number(shift.hoursScheduled);
    }

    // We assume 5 work days in a week to get average daily available hours
    // total hours available in this date range = sum(worker.maxHoursPerWeek / 5 * num_workdays)
    // For simplicity, we just return the raw totals.
    
    let totalHoursAvailable = 0;
    const msPerDay = 1000 * 60 * 60 * 24;
    const numDays = Math.ceil((endDate.getTime() - startDate.getTime()) / msPerDay) + 1;
    // simple heuristic: assume 5 working days per week
    const numWorkDays = Math.max(0, numDays); // we could subtract weekends here
    
    for (const worker of workers) {
       totalHoursAvailable += (worker.maxHoursPerWeek / 5) * numWorkDays;
    }

    const summary = {
      date: `${query.startDate} to ${query.endDate}`,
      totalWorkers,
      totalHoursScheduled,
      totalHoursAvailable,
      projects: Array.from(projectsMap.values()).map(p => ({
        ...p,
        workersAssigned: p.workersAssigned.size
      })),
    };

    return reply.send({ success: true, data: summary });
  });

  // Burnout alerts
  fastify.get("/burnout-alerts", async (request, reply) => {
    const tenantId = request.tenantId;
    
    // Look at current week (Monday to Sunday)
    const today = new Date();
    const dayOfWeek = today.getDay() || 7; // 1-7, Mon-Sun
    const monday = new Date(today);
    monday.setDate(today.getDate() - dayOfWeek + 1);
    monday.setHours(0,0,0,0);
    
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    sunday.setHours(23,59,59,999);

    const workers = await fastify.prisma.worker.findMany({
      where: { tenantId, isActive: true },
    });

    const shifts = await fastify.prisma.shiftAssignment.findMany({
      where: {
        tenantId,
        shiftDate: {
          gte: monday,
          lte: sunday,
        },
        status: { notIn: ["cancelled"] },
      },
    });

    const workerHours = new Map<string, number>();
    for (const shift of shifts) {
      const current = workerHours.get(shift.workerId) || 0;
      workerHours.set(shift.workerId, current + Number(shift.hoursScheduled));
    }

    const alerts = [];

    for (const worker of workers) {
      const scheduledHours = workerHours.get(worker.id) || 0;
      const utilization = (scheduledHours / worker.maxHoursPerWeek) * 100;
      
      if (utilization >= 80) {
        alerts.push({
          workerId: worker.id,
          workerName: worker.name,
          role: worker.role,
          maxHoursPerWeek: worker.maxHoursPerWeek,
          scheduledHours,
          utilizationPercentage: Math.round(utilization),
          status: utilization >= 100 ? "critical" : "warning",
        });
      }
    }

    // Sort by most utilized first
    alerts.sort((a, b) => b.utilizationPercentage - a.utilizationPercentage);

    return reply.send({ success: true, data: alerts });
  });

  // Availability
  fastify.get("/availability", async (request, reply) => {
    const tenantId = request.tenantId;
    const query = request.query as { date: string; trade?: string };
    
    if (!query.date) {
      return reply.status(400).send({ success: false, error: { code: "BAD_REQUEST", message: "date is required" } });
    }

    const shiftDate = new Date(query.date);
    const workersWhere: Record<string, unknown> = { tenantId, isActive: true };
    if (query.trade) {
      workersWhere.trade = query.trade;
    }

    const workers = await fastify.prisma.worker.findMany({
      where: workersWhere,
    });

    const shifts = await fastify.prisma.shiftAssignment.findMany({
      where: {
        tenantId,
        shiftDate,
        status: { notIn: ["cancelled"] },
      }
    });

    // Map worker id to their shifts for that day
    const workerShifts = new Map<string, Record<string, unknown>[]>();
    for (const shift of shifts) {
      if (!workerShifts.has(shift.workerId)) {
        workerShifts.set(shift.workerId, []);
      }
      workerShifts.get(shift.workerId)!.push(shift);
    }

    const availableWorkers = workers.map(worker => {
      const dayShifts = workerShifts.get(worker.id) || [];
      const scheduledHours = dayShifts.reduce((acc, shift) => acc + Number(shift.hoursScheduled), 0);
      return {
        id: worker.id,
        name: worker.name,
        role: worker.role,
        trade: worker.trade,
        scheduledHours,
        maxHoursPerDay: worker.maxHoursPerWeek / 5, // rough estimate
        shifts: dayShifts.map(s => ({ startTime: s.startTime, endTime: s.endTime, projectId: s.projectId }))
      };
    });

    return reply.send({ success: true, data: availableWorkers });
  });
};
