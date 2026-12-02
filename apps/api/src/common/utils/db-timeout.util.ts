import * as databaseModule from "@pillar/database";

const { prisma } = databaseModule;

/**
 * Runs a query block inside a transaction configured with a PostgreSQL-enforced
 * `statement_timeout` (`set_config('statement_timeout', ..., true)`) when `@pillar/database`
 * exports `withStatementTimeout`, falling back cleanly to `prisma` in unit tests with partial mocks.
 */
export async function runWithDbTimeout<TDb = typeof prisma, TResult = unknown>(
  timeoutMs: number,
  fn: (db: TDb) => Promise<TResult>,
): Promise<TResult> {
  if (
    "withStatementTimeout" in databaseModule &&
    typeof databaseModule.withStatementTimeout === "function"
  ) {
    return databaseModule.withStatementTimeout(timeoutMs, (tx) =>
      fn(tx as unknown as TDb),
    );
  }
  return fn(prisma as unknown as TDb);
}
