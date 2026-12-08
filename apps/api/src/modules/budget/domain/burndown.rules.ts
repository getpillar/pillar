import { MoneyDecimal, sumMoney } from "@pillar/shared";

export interface BurndownProjectInput {
  startDate: Date | null;
  createdAt: Date;
  estimatedEnd: Date | null;
}

export interface BurndownItemInput {
  estimatedCost: number;
}

export interface BurndownExpenseInput {
  expenseDate: Date;
  amount: number;
}

export interface BurndownTaskInput {
  completedAt: Date | null;
  updatedAt: Date;
  status: string;
}

export interface BurndownInputs {
  project: BurndownProjectInput;
  budgetItems: BurndownItemInput[];
  expenses: BurndownExpenseInput[];
  tasks: BurndownTaskInput[];
}

export interface BurndownPeriodResult {
  date: string;
  plannedValue: number;
  actualCost: number;
  earnedValue: number;
}

export const calculateBudgetBurndown = (
  inputs: BurndownInputs,
): BurndownPeriodResult[] => {
  const { project, budgetItems, expenses, tasks } = inputs;

  const totalBudget = sumMoney(budgetItems.map((item) => item.estimatedCost));
  const totalTasks = tasks.length;

  const start = project.startDate || project.createdAt;
  const end =
    project.estimatedEnd ||
    new Date(start.getTime() + 180 * 24 * 60 * 60 * 1000); // default 6 months if missing

  const periods: Date[] = [];
  let current = new Date(start.getFullYear(), start.getMonth(), 1); // Start of first month
  const endDate = new Date(end.getFullYear(), end.getMonth() + 1, 0); // End of last month

  while (current <= endDate) {
    const periodEnd = new Date(
      current.getFullYear(),
      current.getMonth() + 1,
      0,
    ); // last day of month
    periods.push(periodEnd);
    current = new Date(current.getFullYear(), current.getMonth() + 1, 1);
  }

  // Ensure today's month is included if the project is currently active
  const today = new Date();
  const todayPeriodEnd = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  if (!periods.some((p) => p.getTime() === todayPeriodEnd.getTime())) {
    if (periods[0] && todayPeriodEnd >= periods[0]) {
      // If it hasn't ended yet
      periods.push(todayPeriodEnd);
    }
  }

  // Sort periods to be sure
  periods.sort((a, b) => a.getTime() - b.getTime());

  const totalDays = Math.max(
    1,
    (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24),
  );

  return periods.map((periodEnd) => {
    // PV: Linear distribution
    const elapsedDays = Math.max(
      0,
      (periodEnd.getTime() - start.getTime()) / (1000 * 60 * 60 * 24),
    );
    let plannedValue = MoneyDecimal.zero();
    if (elapsedDays >= totalDays) {
      plannedValue = totalBudget;
    } else {
      plannedValue = totalBudget.times(elapsedDays).div(totalDays, 6);
    }

    // AC: Sum of expenses
    const actualCost = sumMoney(
      expenses.filter((e) => e.expenseDate <= periodEnd).map((e) => e.amount),
    );

    // EV: Earned Value
    const completedTasksCount = tasks.filter((t) => {
      const completedDate =
        t.completedAt || (t.status === "completed" ? t.updatedAt : null);
      return completedDate && completedDate <= periodEnd;
    }).length;

    const earnedValue =
      totalTasks > 0
        ? totalBudget.times(completedTasksCount).div(totalTasks, 6)
        : MoneyDecimal.zero();

    return {
      date: periodEnd.toISOString().substring(0, 7), // "YYYY-MM"
      plannedValue: plannedValue.toNumber(0),
      actualCost: actualCost.toNumber(0),
      earnedValue: earnedValue.toNumber(0),
    };
  });
};
