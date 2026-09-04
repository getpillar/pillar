/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";

// Services under test
import * as EVMService from "@/modules/analytics/services/evm.service.js";
import * as ForecasterService from "@/modules/analytics/services/forecaster.service.js";
import * as RiskRadarService from "@/modules/analytics/services/risk-radar.service.js";
import * as BudgetService from "@/modules/budget/services/budget.service.js";
import * as EquipmentService from "@/modules/equipment/services/equipment.service.js";
import * as ComplianceDashboardService from "@/modules/compliance/services/compliance-dashboard.service.js";
import * as SafetyIntelligenceService from "@/modules/compliance/services/safety-intelligence.service.js";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      project: { findFirst: vi.fn(), findMany: vi.fn(), findUnique: vi.fn() },
      budgetItem: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
        updateMany: vi.fn(),
      },
      task: { findMany: vi.fn(), count: vi.fn(), aggregate: vi.fn() },
      expense: { findMany: vi.fn(), aggregate: vi.fn() },
      equipment: {
        groupBy: vi.fn(),
        aggregate: vi.fn(),
        count: vi.fn(),
      },
      equipmentAssignment: { findMany: vi.fn() },
      equipmentMaintenance: { aggregate: vi.fn() },
      projectForecast: { findFirst: vi.fn(), create: vi.fn() },
      projectRiskScore: { findFirst: vi.fn(), create: vi.fn() },
      rFI: { findMany: vi.fn(), count: vi.fn() },
      weatherDelay: { aggregate: vi.fn() },
      changeOrder: { aggregate: vi.fn() },
      inspection: { findMany: vi.fn() },
      purchaseOrder: { findMany: vi.fn() },
      safetyIncident: { findMany: vi.fn() },
      insuranceCertificate: { findMany: vi.fn(), count: vi.fn() },
      complianceAlert: {
        findMany: vi.fn(),
        updateMany: vi.fn(),
        findFirst: vi.fn(),
      },
      safetyRiskSnapshot: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
      },
    },
    runInTransaction: vi.fn((fn: any) => fn(prisma)),
  };
});

vi.mock("@/plugins/cache.plugin.js", () => {
  const store = new Map<string, any>();
  return {
    cacheService: {
      get: vi.fn(async (key: string) => store.get(key) || null),
      set: vi.fn(async (key: string, val: any) => {
        store.set(key, val);
      }),
      del: vi.fn(async (key: string) => {
        store.delete(key);
      }),
      invalidateByTenantAndPattern: vi.fn(),
      generateListCacheKey: vi.fn(
        (
          prefix: string,
          tenantId: string,
          params: Record<string, unknown> = {},
        ) => {
          // eslint-disable-next-line security/detect-object-injection
          const sorted = Object.keys(params)
            .sort()
            .map((k) => `${k}=${params[k]}`)
            .join("&");
          return `${prefix}:${tenantId}:list:${sorted}`;
        },
      ),
      _store: store,
    },
  };
});

describe("Dashboard & Analytics Redis Caching (Phase 2 - Rank 15)", () => {
  const tenantId = "tenant-analytics-101";
  const projectId = "proj-analytics-202";

  beforeEach(() => {
    vi.clearAllMocks();
    (cacheService as any)._store.clear();
  });

  describe("EVM Service Caching", () => {
    it("should return cached project EVM metrics on cache hit without querying DB", async () => {
      const cachedData = {
        metrics: {
          projectId,
          projectName: "Cached Tower",
          budgetAtCompletion: 100000,
          earnedValue: 80000,
          actualCost: 50000,
          healthStatus: "HEALTHY" as const,
        } as any,
      };

      await cacheService.set(
        `analytics:${tenantId}:${projectId}:evm`,
        cachedData,
        300,
      );

      const result = await EVMService.getProjectEVMMetrics(tenantId, projectId);

      expect(result.data).toEqual(cachedData);
      expect(prisma.project.findFirst).not.toHaveBeenCalled();
      expect(prisma.budgetItem.findMany).not.toHaveBeenCalled();
    });

    it("should compute, cache with 300s TTL, and return project EVM metrics on cache miss", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
        name: "Fresh Project",
        startDate: new Date("2026-01-01"),
        estimatedEnd: new Date("2026-12-31"),
        budget: 150000,
      } as any);

      vi.mocked(prisma.budgetItem.findMany).mockResolvedValue([
        { estimatedCost: 150000, actualCost: 75000 } as any,
      ]);
      vi.mocked(prisma.task.findMany).mockResolvedValue([
        { progressPercent: 50 } as any,
      ]);

      const result = await EVMService.getProjectEVMMetrics(tenantId, projectId);

      expect(result.data.metrics.projectName).toBe("Fresh Project");
      expect(cacheService.set).toHaveBeenCalledWith(
        `analytics:${tenantId}:${projectId}:evm`,
        expect.objectContaining({ metrics: expect.anything() }),
        300,
      );
    });

    it("should cache and return portfolio EVM summary across all projects", async () => {
      const cachedPortfolio = {
        summary: {
          totalProjectsCount: 5,
          totalBudgetAtCompletion: 500000,
          totalEarnedValue: 400000,
          totalActualCost: 350000,
          overallCPI: 1.14,
          overallSPI: 1.0,
          healthCounts: {
            healthy: 4,
            costOverrun: 1,
            scheduleDelay: 0,
            critical: 0,
          },
          projects: [],
        },
      };

      await cacheService.set(
        `analytics:${tenantId}:evm:portfolio`,
        cachedPortfolio,
        300,
      );

      const result = await EVMService.getPortfolioEVMMetrics(tenantId);

      expect(result.data).toEqual(cachedPortfolio);
      expect(prisma.project.findMany).not.toHaveBeenCalled();
    });
  });

  describe("Budget Analytics & Burndown Caching", () => {
    it("should return cached budget analytics on hit", async () => {
      const cachedBudget = {
        currency: "USD",
        summary: {
          totalBudget: 250000,
          totalEstimated: 250000,
          totalActual: 100000,
        },
        byCategory: {},
        byStatus: { pending: 1, approved: 4, paid: 2 },
        overBudgetItems: [],
        spendingTrend: [],
        itemCount: 7,
      };

      await cacheService.set(
        `analytics:${tenantId}:${projectId}:budget`,
        cachedBudget,
        300,
      );

      const result = await BudgetService.getBudgetAnalytics(
        projectId,
        tenantId,
      );

      expect(result.data).toEqual(cachedBudget);
      expect(prisma.project.findFirst).not.toHaveBeenCalled();
    });

    it("should invalidate budget and burndown caches on budget item creation and update", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
        tenantId,
      } as any);
      vi.mocked(prisma.budgetItem.create).mockResolvedValue({
        id: "bi-1",
        projectId,
        tenantId,
      } as any);
      vi.mocked(prisma.budgetItem.findFirst).mockResolvedValue({
        id: "bi-1",
        projectId,
        tenantId,
      } as any);
      vi.mocked(prisma.budgetItem.updateMany).mockResolvedValue({ count: 1 });
      vi.mocked(prisma.expense.aggregate).mockResolvedValue({
        _sum: { amount: 0 },
      } as any);

      await BudgetService.createBudgetItem({
        tenantId,
        projectId,
        category: "Concrete",
        description: "Foundation",
        estimatedCost: 50000,
      });

      expect(cacheService.del).toHaveBeenCalledWith(
        `analytics:${tenantId}:${projectId}:budget`,
      );
      expect(cacheService.del).toHaveBeenCalledWith(
        `analytics:${tenantId}:${projectId}:burndown`,
      );

      await BudgetService.updateBudgetItem("bi-1", tenantId, {
        actualCost: 60000,
        estimatedCost: 60000,
      });

      expect(cacheService.del).toHaveBeenCalledWith(
        `analytics:${tenantId}:${projectId}:budget`,
      );
      expect(cacheService.del).toHaveBeenCalledWith(
        `analytics:${tenantId}:${projectId}:burndown`,
      );
    });
  });

  describe("Equipment Analytics Caching", () => {
    it("should generate deterministic list cache key and cache equipment analytics", async () => {
      const startDate = new Date("2026-01-01");
      const endDate = new Date("2026-01-31");

      vi.mocked(prisma.equipment.groupBy).mockResolvedValue([
        { status: "available", _count: 10 } as any,
      ]);
      vi.mocked(prisma.equipment.aggregate).mockResolvedValue({
        _sum: {
          currentValue: { toNumber: () => 500000 },
          purchasePrice: { toNumber: () => 600000 },
        },
      } as any);
      vi.mocked(prisma.equipmentAssignment.findMany).mockResolvedValue([]);
      vi.mocked(prisma.equipment.count).mockResolvedValue(10);
      vi.mocked(prisma.equipmentMaintenance.aggregate).mockResolvedValue({
        _count: 2,
        _sum: { totalCost: { toNumber: () => 1500 } },
      } as any);

      const result = await EquipmentService.getEquipmentAnalytics(
        tenantId,
        startDate,
        endDate,
      );

      expect(result.data.summary.totalEquipment).toBe(10);
      expect(cacheService.set).toHaveBeenCalledWith(
        expect.stringContaining(`analytics:${tenantId}:list:`),
        expect.objectContaining({ summary: expect.anything() }),
        300,
      );

      // Subsequent call hits cache
      const cachedResult = await EquipmentService.getEquipmentAnalytics(
        tenantId,
        startDate,
        endDate,
      );
      expect(cachedResult.data.summary.totalEquipment).toBe(10);
    });
  });

  describe("Forecaster & Risk Radar Caching", () => {
    it("should return cached project forecast if present", async () => {
      const cachedForecast = {
        id: "fc-1",
        projectId,
        tenantId,
        predictedEndDate: new Date("2026-11-15"),
        predictedTotalCost: 210000,
      };

      await cacheService.set(
        `analytics:${tenantId}:${projectId}:forecast`,
        cachedForecast,
        300,
      );

      const result = await ForecasterService.getLatestProjectForecast(
        projectId,
        tenantId,
      );

      expect(result).toEqual(cachedForecast);
      expect(prisma.projectForecast.findFirst).not.toHaveBeenCalled();
    });

    it("should return cached risk radar score if present", async () => {
      const cachedRisk = {
        id: "risk-1",
        projectId,
        tenantId,
        overallRiskScore: 72,
        scheduleRisk: 65,
        costRisk: 80,
      };

      await cacheService.set(
        `analytics:${tenantId}:${projectId}:risk-radar`,
        cachedRisk,
        300,
      );

      const result = await RiskRadarService.getLatestRiskRadar(
        projectId,
        tenantId,
      );

      expect(result).toEqual(cachedRisk);
      expect(prisma.projectRiskScore.findFirst).not.toHaveBeenCalled();
    });
  });

  describe("Compliance & Safety Dashboard Caching", () => {
    it("should cache and return compliance overview and dashboard summary", async () => {
      vi.mocked(prisma.insuranceCertificate.count).mockResolvedValue(15);
      vi.mocked(prisma.complianceAlert.findMany).mockResolvedValue([
        { severity: "critical", entityType: "subcontractor" } as any,
      ]);

      const result =
        await ComplianceDashboardService.getComplianceOverview(tenantId);

      expect(result.data.totalCertificates).toBe(15);
      expect(cacheService.set).toHaveBeenCalledWith(
        `analytics:${tenantId}:compliance:overview`,
        expect.anything(),
        300,
      );

      // Verify invalidation on alert dismissal
      vi.mocked(prisma.complianceAlert.updateMany).mockResolvedValue({
        count: 1,
      });
      await ComplianceDashboardService.dismissAlert("alert-1", tenantId);

      expect(cacheService.del).toHaveBeenCalledWith(
        `analytics:${tenantId}:compliance:overview`,
      );
      expect(cacheService.del).toHaveBeenCalledWith(
        `analytics:${tenantId}:compliance:dashboard`,
      );
    });

    it("should cache safety dashboard snapshot and trends", async () => {
      const mockSnapshot = {
        id: "snap-1",
        projectId,
        tenantId,
        safetyScore: 92,
        openViolations: 1,
      };

      vi.mocked(prisma.safetyRiskSnapshot.findFirst).mockResolvedValue(
        mockSnapshot as any,
      );

      const result = await SafetyIntelligenceService.getSafetyDashboard(
        projectId,
        tenantId,
      );

      expect(result.data).toEqual(mockSnapshot);
      expect(cacheService.set).toHaveBeenCalledWith(
        `analytics:${tenantId}:${projectId}:safety-dashboard`,
        mockSnapshot,
        300,
      );
    });
  });
});
