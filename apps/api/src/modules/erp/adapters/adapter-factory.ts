import type { ErpConnection, PrismaClient } from "@pillar/database";
import type { ErpAdapter } from "@/modules/erp/adapters/erp-adapter.interface.js";
import { QuickBooksAdapter } from "@/modules/erp/adapters/quickbooks.adapter.js";

export class UnsupportedErpProviderError extends Error {
  public readonly code = "PROVIDER_NOT_IMPLEMENTED";
  public readonly provider: string;

  constructor(provider: string) {
    super(`Provider ${provider} is not fully implemented yet.`);
    this.name = "UnsupportedErpProviderError";
    this.provider = provider;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function createErpAdapter(
  connection: ErpConnection,
  prisma?: PrismaClient,
): ErpAdapter {
  switch (connection.provider) {
    case "quickbooks_online":
      return new QuickBooksAdapter(connection, prisma);
    case "sage_300":
    case "procore":
    case "xero":
    case "custom":
      throw new UnsupportedErpProviderError(connection.provider);
    default:
      throw new Error(`Unknown provider ${connection.provider}`);
  }
}
