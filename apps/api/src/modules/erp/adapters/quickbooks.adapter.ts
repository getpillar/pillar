import type {
  ErpAdapter,
  ExternalExpense,
  ExternalPO,
  ExternalAccount,
} from "@/modules/erp/adapters/erp-adapter.interface.js";
import type { ErpConnection } from "@pillar/database";

export class QuickBooksAdapter implements ErpAdapter {
  constructor(_connection: ErpConnection) {
    // Use connection for auth context
  }

  async testConnection(): Promise<boolean> {
    // Mock implementation
    return true;
  }

  async pushExpense(_expense: unknown): Promise<string> {
    // Mock implementation
    return `qb-exp-${Date.now()}`;
  }

  async pullExpenses(_since: Date): Promise<ExternalExpense[]> {
    return [];
  }

  async pushPurchaseOrder(_po: unknown): Promise<string> {
    return `qb-po-${Date.now()}`;
  }

  async pullPurchaseOrders(_since: Date): Promise<ExternalPO[]> {
    return [];
  }

  async pushBudgetItem(_item: unknown): Promise<string> {
    return `qb-budget-${Date.now()}`;
  }

  async getChartOfAccounts(): Promise<ExternalAccount[]> {
    return [
      { id: "100", name: "Checking", type: "Bank" },
      { id: "200", name: "Accounts Payable", type: "Liability" },
      { id: "500", name: "Materials", type: "Expense" },
      { id: "501", name: "Labor", type: "Expense" },
    ];
  }

  async refreshAuth(): Promise<void> {
    // In a real scenario, this would call QB OAuth token endpoint
  }
}
