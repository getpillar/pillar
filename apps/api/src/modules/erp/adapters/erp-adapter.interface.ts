export interface ExternalExpense {
  id: string;
  amount: number;
  date: string;
  category: string;
}

export interface ExternalPO {
  id: string;
  total: number;
  status: string;
}

export interface ExternalAccount {
  id: string;
  name: string;
  type: string;
}

export interface ErpAdapter {
  testConnection(): Promise<boolean>;
  pushExpense(expense: unknown): Promise<string>;
  pullExpenses(since: Date): Promise<ExternalExpense[]>;
  pushPurchaseOrder(po: unknown): Promise<string>;
  pullPurchaseOrders(since: Date): Promise<ExternalPO[]>;
  pushBudgetItem(item: unknown): Promise<string>;
  getChartOfAccounts(): Promise<ExternalAccount[]>;
  refreshAuth(): Promise<void>;
}
