import type { FastifyPluginAsync } from "fastify";
import { projectIdParamSchema } from "../../common/schemas/common.schema.js";
import { clockInSchema, clockOutSchema } from "@buildtrack/shared";

// Distance helper
function isWithinGeofence(
  workerLat: number, workerLng: number,
  projectLat: number, projectLng: number,
  radiusMeters: number
): boolean {
  const R = 6371000; // Earth radius in meters
  const dLat = (projectLat - workerLat) * Math.PI / 180;
  const dLng = (projectLng - workerLng) * Math.PI / 180;
  const a = Math.sin(dLat/2)**2 +
    Math.cos(workerLat * Math.PI/180) * Math.cos(projectLat * Math.PI/180) *
    Math.sin(dLng/2)**2;
  const distance = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return distance <= radiusMeters;
}

export const timecardRoutes: FastifyPluginAsync = async (fastify) => {
  // Clock In
  fastify.post("/clock-in", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const body = clockInSchema.parse(request.body);

    const project = await fastify.prisma.project.findFirst({
      where: { id: body.projectId, tenantId },
    });

    if (!project) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    let withinFence = false;
    if (project.latitude && project.longitude) {
      withinFence = isWithinGeofence(
        body.latitude, body.longitude,
        project.latitude, project.longitude,
        project.geofenceRadius
      );
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // Find or create timecard for the day
    let timecard = await fastify.prisma.timecard.findFirst({
      where: {
        workerId: body.workerId,
        projectId: body.projectId,
        cardDate: today,
      },
    });

    if (!timecard) {
      timecard = await fastify.prisma.timecard.create({
        data: {
          tenantId,
          workerId: body.workerId,
          projectId: body.projectId,
          cardDate: today,
        },
      });
    }

    // Check if already clocked in
    const existingEntry = await fastify.prisma.timecardEntry.findFirst({
      where: {
        timecardId: timecard.id,
        clockOutAt: null,
      }
    });

    if (existingEntry) {
      return reply.status(400).send({
        success: false,
        error: { code: "BAD_REQUEST", message: "Already clocked in" },
      });
    }

    const entry = await fastify.prisma.timecardEntry.create({
      data: {
        timecardId: timecard.id,
        clockInAt: new Date(),
        clockInLat: body.latitude,
        clockInLng: body.longitude,
        clockInAccuracy: body.accuracy,
        clockInWithinFence: withinFence,
        entryType: body.entryType,
      },
    });

    return reply.status(201).send({ success: true, data: { timecard, entry } });
  });

  // Clock Out
  fastify.post("/clock-out/:entryId", async (request, reply) => {
    const { entryId } = request.params as { entryId: string };
    const body = clockOutSchema.parse(request.body);
    const tenantId = request.tenantId;

    const entry = await fastify.prisma.timecardEntry.findUnique({
      where: { id: entryId },
      include: { timecard: { include: { project: true } } },
    });

    if (!entry || entry.timecard.tenantId !== tenantId) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Entry not found" },
      });
    }

    if (entry.clockOutAt) {
      return reply.status(400).send({
        success: false,
        error: { code: "BAD_REQUEST", message: "Already clocked out" },
      });
    }

    let withinFence = false;
    const project = entry.timecard.project;
    if (project.latitude && project.longitude) {
      withinFence = isWithinGeofence(
        body.latitude, body.longitude,
        project.latitude, project.longitude,
        project.geofenceRadius
      );
    }

    const clockOutAt = new Date();
    const hoursWorked = (clockOutAt.getTime() - entry.clockInAt.getTime()) / (1000 * 60 * 60);

    const updatedEntry = await fastify.prisma.timecardEntry.update({
      where: { id: entryId },
      data: {
        clockOutAt,
        clockOutLat: body.latitude,
        clockOutLng: body.longitude,
        clockOutAccuracy: body.accuracy,
        clockOutWithinFence: withinFence,
        hoursWorked,
        notes: body.notes,
      },
    });

    // Update timecard totals
    const allEntries = await fastify.prisma.timecardEntry.findMany({
      where: { timecardId: entry.timecardId, clockOutAt: { not: null } },
    });

    let totalRegular = 0;
    let totalOvertime = 0;
    for (const e of allEntries) {
      if (e.entryType === "overtime") {
        totalOvertime += Number(e.hoursWorked || 0);
      } else {
        totalRegular += Number(e.hoursWorked || 0);
      }
    }

    await fastify.prisma.timecard.update({
      where: { id: entry.timecardId },
      data: {
        totalRegularHours: totalRegular,
        totalOvertimeHours: totalOvertime,
        totalHours: totalRegular + totalOvertime,
      }
    });

    return reply.send({ success: true, data: updatedEntry });
  });

  // Get project timecards
  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const timecards = await fastify.prisma.timecard.findMany({
      where: { projectId, tenantId },
      include: {
        worker: true,
        entries: { orderBy: { clockInAt: "asc" } }
      },
      orderBy: { cardDate: "desc" },
    });

    return reply.send({ success: true, data: timecards });
  });

  // Summary weekly
  fastify.get("/summary/weekly", async (request, reply) => {
    const tenantId = request.tenantId;
    const query = request.query as { projectId?: string };
    
    // get last 7 days
    const today = new Date();
    const weekAgo = new Date(today);
    weekAgo.setDate(today.getDate() - 7);
    weekAgo.setHours(0,0,0,0);

    const timecards = await fastify.prisma.timecard.findMany({
      where: { 
        tenantId,
        projectId: query.projectId ? query.projectId : undefined,
        cardDate: { gte: weekAgo }
      },
      include: { worker: true }
    });

    const summaryMap = new Map<string, Record<string, unknown>>();
    for (const tc of timecards) {
      if (!summaryMap.has(tc.workerId)) {
        summaryMap.set(tc.workerId, {
          workerId: tc.workerId,
          workerName: tc.worker.name,
          totalHours: 0,
          days: {},
        });
      }
      
      const sum = summaryMap.get(tc.workerId);
      if (sum) {
        const dateStr = tc.cardDate.toISOString().split("T")[0];
        const daysRecord = sum.days as Record<string, number>;
        daysRecord[dateStr] = (daysRecord[dateStr] || 0) + Number(tc.totalHours);
        sum.totalHours = (sum.totalHours as number) + Number(tc.totalHours);
      }
    }

    return reply.send({ success: true, data: Array.from(summaryMap.values()) });
  });
};
