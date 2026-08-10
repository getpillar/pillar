import type { CpmAnalysisResult, CpmTaskMetrics } from "@pillar/shared";

export interface TaskCpmInput {
  id: string;
  title: string;
  startDate?: Date | string | null;
  dueDate?: Date | string | null;
  estimatedHours?: number | null;
  dependsOn?: string[];
}

export const calculateCPM = (tasks: TaskCpmInput[]): CpmAnalysisResult => {
  if (tasks.length === 0) {
    return {
      totalDurationDays: 0,
      criticalPathTaskIds: [],
      tasks: [],
    };
  }

  const taskMap = new Map<string, TaskCpmInput>();
  const successorsMap = new Map<string, string[]>();
  const predecessorsMap = new Map<string, string[]>();

  for (const t of tasks) {
    taskMap.set(t.id, t);
    successorsMap.set(t.id, []);
    predecessorsMap.set(t.id, t.dependsOn || []);
  }

  for (const t of tasks) {
    for (const depId of t.dependsOn || []) {
      if (successorsMap.has(depId)) {
        successorsMap.get(depId)!.push(t.id);
      }
    }
  }

  // Helper to get duration in days
  const getDurationDays = (t: TaskCpmInput): number => {
    if (t.estimatedHours && t.estimatedHours > 0) {
      return Math.ceil(t.estimatedHours / 8);
    }
    if (t.startDate && t.dueDate) {
      const s = new Date(t.startDate).getTime();
      const d = new Date(t.dueDate).getTime();
      const diff = Math.ceil((d - s) / (1000 * 60 * 60 * 24));
      return diff > 0 ? diff : 1;
    }
    return 1;
  };

  const earlyStart = new Map<string, number>();
  const earlyFinish = new Map<string, number>();

  // Initialize ES and EF
  for (const t of tasks) {
    earlyStart.set(t.id, 0);
    earlyFinish.set(t.id, getDurationDays(t));
  }

  // Forward Pass
  let changed = true;
  let iterations = 0;
  const maxIterations = tasks.length * 2;

  while (changed && iterations < maxIterations) {
    changed = false;
    iterations++;

    for (const t of tasks) {
      const preds = predecessorsMap.get(t.id) || [];
      if (preds.length > 0) {
        let maxPredEF = 0;
        for (const pId of preds) {
          const pEF = earlyFinish.get(pId) || 0;
          if (pEF > maxPredEF) maxPredEF = pEF;
        }

        const currentES = earlyStart.get(t.id) || 0;
        if (maxPredEF > currentES) {
          earlyStart.set(t.id, maxPredEF);
          earlyFinish.set(t.id, maxPredEF + getDurationDays(t));
          changed = true;
        }
      }
    }
  }

  // Find max EF (Project Duration)
  let projectDurationDays = 0;
  for (const t of tasks) {
    const ef = earlyFinish.get(t.id) || 0;
    if (ef > projectDurationDays) projectDurationDays = ef;
  }

  const lateStart = new Map<string, number>();
  const lateFinish = new Map<string, number>();

  // Initialize LF and LS to projectDurationDays
  for (const t of tasks) {
    lateFinish.set(t.id, projectDurationDays);
    lateStart.set(t.id, projectDurationDays - getDurationDays(t));
  }

  // Backward Pass
  changed = true;
  iterations = 0;

  while (changed && iterations < maxIterations) {
    changed = false;
    iterations++;

    for (const t of tasks) {
      const succs = successorsMap.get(t.id) || [];
      if (succs.length > 0) {
        let minSuccLS = projectDurationDays;
        for (const sId of succs) {
          const sLS = lateStart.get(sId) ?? projectDurationDays;
          if (sLS < minSuccLS) minSuccLS = sLS;
        }

        const currentLF = lateFinish.get(t.id) ?? projectDurationDays;
        if (minSuccLS < currentLF) {
          lateFinish.set(t.id, minSuccLS);
          lateStart.set(t.id, minSuccLS - getDurationDays(t));
          changed = true;
        }
      }
    }
  }

  // Calculate Floats and Critical Path
  const taskMetrics: CpmTaskMetrics[] = [];
  const criticalPathTaskIds: string[] = [];

  for (const t of tasks) {
    const es = earlyStart.get(t.id) || 0;
    const ef = earlyFinish.get(t.id) || 0;
    const ls = lateStart.get(t.id) || 0;
    const lf = lateFinish.get(t.id) || 0;
    const duration = getDurationDays(t);

    const totalFloat = Math.max(0, ls - es);

    const succs = successorsMap.get(t.id) || [];
    let freeFloat = totalFloat;
    if (succs.length > 0) {
      let minSuccES = projectDurationDays;
      for (const sId of succs) {
        const sES = earlyStart.get(sId) || 0;
        if (sES < minSuccES) minSuccES = sES;
      }
      freeFloat = Math.max(0, minSuccES - ef);
    }

    const isCritical = totalFloat === 0;
    if (isCritical) {
      criticalPathTaskIds.push(t.id);
    }

    taskMetrics.push({
      taskId: t.id,
      title: t.title,
      durationDays: duration,
      earlyStartDays: es,
      earlyFinishDays: ef,
      lateStartDays: ls,
      lateFinishDays: lf,
      totalFloatDays: totalFloat,
      freeFloatDays: freeFloat,
      isCritical,
    });
  }

  return {
    totalDurationDays: projectDurationDays,
    criticalPathTaskIds,
    tasks: taskMetrics,
  };
};
