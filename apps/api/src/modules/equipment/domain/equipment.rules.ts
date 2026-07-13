export interface EquipmentInput {
  nextMaintenanceDate: Date | null;
  _count: {
    assignments: number;
    maintenanceRecords: number;
  };
}

export const calculateEquipmentStatus = (
  eq: EquipmentInput,
  now: Date = new Date(),
) => {
  const maintenanceDue = eq.nextMaintenanceDate
    ? new Date(eq.nextMaintenanceDate) <= now
    : false;

  return {
    maintenanceDue,
    totalAssignments: eq._count.assignments,
    totalMaintenanceRecords: eq._count.maintenanceRecords,
  };
};
