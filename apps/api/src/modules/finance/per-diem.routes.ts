import { FastifyPluginAsync } from "fastify";
import { prisma } from "@buildtrack/database";
import { 
  CalculatePerDiemSchema,
  CreatePerDiemRecordSchema
} from "@buildtrack/shared";
import { lookupGsaRate } from "./gsa-rates";

export const perDiemRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/rates/:zipCode", async (request, _reply) => {
    const { zipCode } = request.params as { zipCode: string };
    const rate = await lookupGsaRate(zipCode);
    return { data: rate };
  });

  fastify.post("/calculate", async (request, _reply) => {
    const data = CalculatePerDiemSchema.parse(request.body);
    const rate = await lookupGsaRate(data.jobSiteZip);

    const start = new Date(data.startDate);
    const end = new Date(data.endDate);
    
    // Calculate total days (inclusive)
    const diffTime = Math.abs(end.getTime() - start.getTime());
    const totalDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
    
    if (totalDays <= 0) {
      throw new Error("End date must be after start date");
    }

    // Proration logic: first and last days are 75% of meals and incidentals
    // Standard days (if totalDays > 2) are 100%
    let totalMeals = 0;
    const firstLastDayRate = rate.meals * 0.75;

    if (totalDays === 1) {
      totalMeals = firstLastDayRate;
    } else {
      totalMeals = (firstLastDayRate * 2) + (rate.meals * (totalDays - 2));
    }

    const totalLodging = rate.lodging * (totalDays - 1); // Lodging is per night
    const totalIncidentals = rate.incidentals * totalDays;
    
    const totalAmount = totalLodging + totalMeals + totalIncidentals;

    return {
      data: {
        totalDays,
        rate,
        firstLastDayRate,
        totalLodging,
        totalMeals,
        totalIncidentals,
        totalAmount,
      }
    };
  });

  fastify.get("/project/:projectId", async (request, _reply) => {
    const { projectId } = request.params as { projectId: string };
    // Assuming tenantId is extracted from auth middleware, defaulting to "tenant-1" for demo
    const tenantId = "tenant-1";

    const records = await prisma.perDiemRecord.findMany({
      where: { tenantId, projectId },
      orderBy: { startDate: "desc" },
    });

    return { data: records };
  });

  fastify.post("/", async (request, _reply) => {
    const data = CreatePerDiemRecordSchema.parse(request.body);
    const tenantId = "tenant-1";

    // 1. Calculate the rates
    const rate = await lookupGsaRate(data.jobSiteZip);
    const start = new Date(data.startDate);
    const end = new Date(data.endDate);
    const diffTime = Math.abs(end.getTime() - start.getTime());
    const totalDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;

    let totalMeals = 0;
    const firstLastDayRate = rate.meals * 0.75;

    if (totalDays === 1) {
      totalMeals = firstLastDayRate;
    } else {
      totalMeals = (firstLastDayRate * 2) + (rate.meals * (totalDays - 2));
    }

    const totalLodging = rate.lodging * (totalDays - 1);
    const totalIncidentals = rate.incidentals * totalDays;
    const totalAmount = totalLodging + totalMeals + totalIncidentals;

    const record = await prisma.perDiemRecord.create({
      data: {
        tenantId,
        projectId: data.projectId,
        workerId: data.workerId,
        startDate: start,
        endDate: end,
        totalDays,
        jobSiteZip: data.jobSiteZip,
        homeZip: data.homeZip,
        city: rate.city,
        state: rate.state,
        county: rate.county,
        lodgingRate: rate.lodging,
        mealsRate: rate.meals,
        incidentalRate: rate.incidentals,
        totalDailyRate: rate.lodging + rate.meals + rate.incidentals,
        fiscalYear: rate.fiscalYear,
        firstLastDayRate,
        totalLodging,
        totalMeals,
        totalIncidentals,
        totalAmount,
        notes: data.notes,
        createdBy: "user-1",
        status: "calculated",
      },
    });

    return { data: record };
  });

  fastify.post("/:id/submit", async (request, _reply) => {
    const { id } = request.params as { id: string };
    const tenantId = "tenant-1";

    const record = await prisma.perDiemRecord.update({
      where: { id, tenantId },
      data: {
        status: "submitted",
        submittedAt: new Date(),
      },
    });

    return { data: record };
  });

  fastify.post("/:id/approve", async (request, _reply) => {
    const { id } = request.params as { id: string };
    const tenantId = "tenant-1";

    const record = await prisma.perDiemRecord.update({
      where: { id, tenantId },
      data: {
        status: "approved",
        approvedBy: "user-1",
        approvedAt: new Date(),
      },
    });

    return { data: record };
  });
  
  fastify.delete("/:id", async (request, _reply) => {
    const { id } = request.params as { id: string };
    const tenantId = "tenant-1";

    await prisma.perDiemRecord.delete({
      where: { id, tenantId },
    });

    return { success: true };
  });
};
