export interface CapacityInput {
  startDate: Date;
  endDate: Date;
  workers?: Array<{ maxHoursPerWeek: number }>;
  workerAggregate?: {
    count: number;
    totalMaxHoursPerWeek: number;
  };
  shifts: Array<{
    projectId: string;
    projectName: string;
    workerId: string;
    hoursScheduled: number;
  }>;
}

export const calculateCapacitySummary = (input: CapacityInput) => {
  const projectsMap = new Map<
    string,
    {
      projectId: string;
      projectName: string;
      workersAssigned: Set<string>;
      hoursScheduled: number;
    }
  >();

  let totalHoursScheduled = 0;

  for (const shift of input.shifts) {
    totalHoursScheduled += shift.hoursScheduled;

    const projectId = shift.projectId;
    let projectData = projectsMap.get(projectId);
    if (!projectData) {
      projectData = {
        projectId,
        projectName: shift.projectName,
        workersAssigned: new Set<string>(),
        hoursScheduled: 0,
      };
      projectsMap.set(projectId, projectData);
    }

    projectData.workersAssigned.add(shift.workerId);
    projectData.hoursScheduled += shift.hoursScheduled;
  }

  const msPerDay = 1000 * 60 * 60 * 24;
  const numDays =
    Math.ceil(
      (input.endDate.getTime() - input.startDate.getTime()) / msPerDay,
    ) + 1;
  const numWorkDays = Math.max(0, numDays);

  const totalWorkers = input.workerAggregate
    ? input.workerAggregate.count
    : (input.workers?.length ?? 0);
  const totalMaxHoursPerWeek = input.workerAggregate
    ? input.workerAggregate.totalMaxHoursPerWeek
    : (input.workers ?? []).reduce((sum, w) => sum + w.maxHoursPerWeek, 0);
  const totalHoursAvailable = (totalMaxHoursPerWeek / 5) * numWorkDays;

  return {
    totalWorkers,
    totalHoursScheduled,
    totalHoursAvailable,
    projects: Array.from(projectsMap.values()).map((p) => ({
      ...p,
      workersAssigned: p.workersAssigned.size,
    })),
  };
};
