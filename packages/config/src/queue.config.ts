export interface JobRetentionOptions {
  count: number;
  age: number;
}

export interface DefaultJobOptionsConfig {
  removeOnComplete: JobRetentionOptions;
  removeOnFail: JobRetentionOptions;
}

/**
 * Standard job retention policy across all BullMQ queues:
 * - Keeps completed jobs capped to 500 (or 24h) to prevent unbounded Redis key accumulation.
 * - Caps failed jobs to at most 100 entries for up to 7 days, allowing sufficient debugging
 *   window while preventing failed job payloads from exhausting Redis RAM.
 */
export const DEFAULT_JOB_OPTIONS: DefaultJobOptionsConfig = Object.freeze({
  removeOnComplete: {
    count: 500,
    age: 24 * 3600, // 24 hours in seconds
  },
  removeOnFail: {
    count: 100,
    age: 7 * 24 * 3600, // 7 days in seconds
  },
});

export interface BaseQueueOptions<TConnection = unknown> {
  connection: TConnection;
  defaultJobOptions: DefaultJobOptionsConfig;
}

/**
 * Constructs standard BullMQ queue options binding a dedicated Redis connection
 * with the standard enterprise job retention policy.
 */
export function getQueueOptions<TConnection>(
  connection: TConnection,
): BaseQueueOptions<TConnection> {
  return {
    connection,
    defaultJobOptions: DEFAULT_JOB_OPTIONS,
  };
}
