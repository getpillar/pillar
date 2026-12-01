import { describe, it, expect } from "vitest";
import {
  calculateProjectHealth,
  ProjectHealthMetrics,
} from "../domain/project-health.rules.js";

describe("Project Health Calculation", () => {
  const getBaseMetrics = (): ProjectHealthMetrics => ({
    tasks: { active: 10, overdue: 0 },
    budget: { total: 100000, spent: 50000 },
    rfis: { open: 5, overdue: 0, criticalOverdue: 0 },
    safety: { openIncidents: 0, highCriticalIncidents: 0, oshaRecordable: 0 },
  });

  it("should return a perfect score for a project with no issues", () => {
    const metrics = getBaseMetrics();
    const result = calculateProjectHealth(metrics);

    expect(result.score).toBe(100);
    expect(result.status).toBe("on_track");
    expect(result.factors).toEqual({
      schedule: 100,
      budget: 100,
      rfi: 100,
      safety: 100,
    });
  });

  it("should deduct schedule points for overdue tasks", () => {
    const metrics = getBaseMetrics();
    metrics.tasks.overdue = 5; // 50% overdue

    const result = calculateProjectHealth(metrics);

    expect(result.factors.schedule).toBe(50); // 100 - 50%
    // Overall score: (50 * 0.3) + (100 * 0.3) + (100 * 0.2) + (100 * 0.2) = 15 + 30 + 20 + 20 = 85
    expect(result.score).toBe(85);
    expect(result.status).toBe("on_track"); // >= 80 is on_track
  });

  it("should handle edge case where tasks are overdue but active is 0", () => {
    const metrics = getBaseMetrics();
    metrics.tasks.active = 0;
    metrics.tasks.overdue = 1;

    const result = calculateProjectHealth(metrics);
    expect(result.factors.schedule).toBe(0);
  });

  it("should deduct budget points for overspending", () => {
    const metrics = getBaseMetrics();
    metrics.budget.spent = 125000; // 25% over budget

    const result = calculateProjectHealth(metrics);

    // 100 - (0.25 * 200) = 100 - 50 = 50
    expect(result.factors.budget).toBe(50);
  });

  it("should cap budget score at 0 when severely over budget", () => {
    const metrics = getBaseMetrics();
    metrics.budget.spent = 200000; // 100% over budget

    const result = calculateProjectHealth(metrics);

    // 100 - (1.0 * 200) = -100 -> cap at 0
    expect(result.factors.budget).toBe(0);
  });

  it("should deduct RFI points for total overdue and critical overdue subset", () => {
    const metrics = getBaseMetrics();
    // 3 total overdue RFIs where 1 is critical (2 non-critical = -20, 1 critical = -20)
    metrics.rfis.overdue = 3;
    metrics.rfis.criticalOverdue = 1;

    const result = calculateProjectHealth(metrics);

    expect(result.factors.rfi).toBe(60); // 100 - 40
  });

  it("should deduct 10 points for non-critical overdue and 20 points for critical overdue without double counting", () => {
    const singleCriticalOnly = getBaseMetrics();
    singleCriticalOnly.rfis.overdue = 1;
    singleCriticalOnly.rfis.criticalOverdue = 1;
    expect(calculateProjectHealth(singleCriticalOnly).factors.rfi).toBe(80);

    const mixedOverdue = getBaseMetrics();
    mixedOverdue.rfis.overdue = 2; // 1 non-critical (-10) + 1 critical (-20)
    mixedOverdue.rfis.criticalOverdue = 1;
    expect(calculateProjectHealth(mixedOverdue).factors.rfi).toBe(70);
  });

  it("should clamp non-critical RFI count when criticalOverdue exceeds overdue", () => {
    const metrics = getBaseMetrics();
    metrics.rfis.overdue = 0;
    metrics.rfis.criticalOverdue = 2;

    const result = calculateProjectHealth(metrics);

    expect(result.factors.rfi).toBe(60); // 2 * -20
  });

  it("should deduct safety points for incidents", () => {
    const metrics = getBaseMetrics();
    metrics.safety.highCriticalIncidents = 1; // -25 points
    metrics.safety.oshaRecordable = 1; // -50 points

    const result = calculateProjectHealth(metrics);

    expect(result.factors.safety).toBe(25); // 100 - 75
  });

  it("should correctly classify status as 'at_risk' (60-79)", () => {
    const metrics = getBaseMetrics();
    metrics.tasks.overdue = 5; // 50 schedule -> -15 to overall
    metrics.budget.spent = 125000; // 50 budget -> -15 to overall
    // Score should be 70

    const result = calculateProjectHealth(metrics);
    expect(result.score).toBe(70);
    expect(result.status).toBe("at_risk");
  });

  it("should correctly classify status as 'off_track' (< 60)", () => {
    const metrics = getBaseMetrics();
    metrics.tasks.overdue = 10; // 0 schedule -> -30 to overall
    metrics.budget.spent = 150000; // 0 budget -> -30 to overall
    // Score should be 40

    const result = calculateProjectHealth(metrics);
    expect(result.score).toBe(40);
    expect(result.status).toBe("off_track");
  });

  it("should override status to 'at_risk' if OSHA recordable incident exists, even if score is >= 80", () => {
    const metrics = getBaseMetrics();
    // Only one OSHA incident: safety score is 50.
    // Overall score = (100*.3) + (100*.3) + (100*.2) + (50*.2) = 30 + 30 + 20 + 10 = 90
    metrics.safety.oshaRecordable = 1;

    const result = calculateProjectHealth(metrics);
    expect(result.score).toBe(90); // Score is high
    expect(result.status).toBe("at_risk"); // But status is overridden to at_risk
  });
});
