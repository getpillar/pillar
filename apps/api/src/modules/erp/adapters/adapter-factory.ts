import type { ErpConnection } from "@pillar/database";
import type { ErpAdapter } from "@/modules/erp/adapters/erp-adapter.interface.js";
import { QuickBooksAdapter } from "@/modules/erp/adapters/quickbooks.adapter.js";

export function createErpAdapter(connection: ErpConnection): ErpAdapter {
  switch (connection.provider) {
    case "quickbooks_online":
      return new QuickBooksAdapter(connection);
    case "sage_300":
    case "procore":
    case "xero":
    case "custom":
      throw new Error(
        `Provider ${connection.provider} is not fully implemented yet.`,
      );
    default:
      throw new Error(`Unknown provider ${connection.provider}`);
  }
}
