export interface GenomeTask {
  dueDate?: Date | null;
  completedAt?: Date | null;
}

export interface GenomeInspection {
  result: string;
}

export interface GenomeIncident {
  severity: string;
}

export interface GenomeCert {
  status: string;
  expirationDate: Date;
}

export interface SubcontractorGenomeInputs {
  tasks: GenomeTask[];
  inspections: GenomeInspection[];
  punchListItemsCount: number;
  incidents: GenomeIncident[];
  certs: GenomeCert[];
  changeOrdersCount: number;
}

export interface SubcontractorGenomeResult {
  overallScore: number;
  onTimeScore: number;
  qualityScore: number;
  safetyScore: number;
  complianceScore: number;
  financialScore: number;
  rating: number; // 0.0-5.0 scale
  totalTasks: number;
}

export const calculateSubcontractorGenomeRules = (
  inputs: SubcontractorGenomeInputs,
): SubcontractorGenomeResult => {
  const {
    tasks,
    inspections,
    punchListItemsCount,
    incidents,
    certs,
    changeOrdersCount,
  } = inputs;

  // 1. On-Time Score (Tasks)
  let onTimeScore = 100;
  if (tasks.length > 0) {
    const onTimeTasks = tasks.filter(
      (t) => t.dueDate && t.completedAt && t.completedAt <= t.dueDate,
    );
    onTimeScore = (onTimeTasks.length / tasks.length) * 100;
  }

  // 2. Quality Score (Inspections & Punch List Items)
  let qualityScore = 100;
  if (inspections.length > 0) {
    const passed = inspections.filter((i) => i.result === "pass");
    qualityScore = (passed.length / inspections.length) * 100;
  }
  // Deduct for punch list items
  qualityScore = Math.max(0, qualityScore - punchListItemsCount * 2);

  // 3. Safety Score
  let safetyScore = 100;
  for (const incident of incidents) {
    if (incident.severity === "low") safetyScore -= 5;
    else if (incident.severity === "medium") safetyScore -= 15;
    else if (incident.severity === "high") safetyScore -= 30;
    else if (incident.severity === "critical") safetyScore -= 50;
  }
  safetyScore = Math.max(0, safetyScore);

  // 4. Compliance Score
  let complianceScore = 100;
  if (certs.length > 0) {
    const activeCerts = certs.filter(
      (c) => c.status === "active" && c.expirationDate >= new Date(),
    );
    complianceScore = (activeCerts.length / certs.length) * 100;
  } else {
    // If no certificates, penalize
    complianceScore = 0;
  }

  // 5. Financial Score
  // Base 100, penalize for change orders (volume/value)
  let financialScore = 100;
  financialScore -= changeOrdersCount * 5; // -5 points per change order
  financialScore = Math.max(0, financialScore);

  // Overall Score (Equal Weighting)
  const overallScore =
    (onTimeScore +
      qualityScore +
      safetyScore +
      complianceScore +
      financialScore) /
    5;

  const rating = overallScore / 20; // 0-100 scale to 0.0-5.0 scale

  return {
    overallScore,
    onTimeScore,
    qualityScore,
    safetyScore,
    complianceScore,
    financialScore,
    rating,
    totalTasks: tasks.length,
  };
};
