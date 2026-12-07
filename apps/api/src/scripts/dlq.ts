import {
  dlqService,
  isManagedQueueName,
  MANAGED_QUEUE_NAMES,
  type ManagedQueueName,
} from "@/common/services/dlq.service.js";
import {
  analyticsQueue,
  bulkImportsQueue,
  notificationsQueue,
  pillarAIQueue,
  reportsQueue,
  systemQueue,
} from "@/common/queues.js";
import { redis } from "@/common/redis.js";

function getFlagValue(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  if (index === -1 || index + 1 >= args.length) {
    return undefined;
  }
  return args[index + 1];
}

function printUsage(): void {
  process.stdout.write(
    [
      "Pillar BullMQ DLQ Operations CLI",
      "",
      "Usage:",
      "  dlq inspect [--queue <name>] [--tenant <id>] [--exhausted] [--limit <n>]",
      "  dlq alerts  [--queue <name>] [--tenant <id>] [--limit <n>]",
      "  dlq retry   --queue <name> --job <id> [--tenant <id>]",
      "  dlq retry-all --queue <name> [--tenant <id>] [--limit <n>] [--exhausted]",
      "  dlq discard --queue <name> --job <id> [--tenant <id>]",
      "",
      `Managed queues: ${MANAGED_QUEUE_NAMES.join(", ")}`,
      "",
    ].join("\n"),
  );
}

function parseOptionalQueue(raw?: string): ManagedQueueName | undefined {
  if (!raw) return undefined;
  if (!isManagedQueueName(raw)) {
    throw new Error(
      `Invalid queue "${raw}". Expected one of: ${MANAGED_QUEUE_NAMES.join(", ")}`,
    );
  }
  return raw;
}

async function closeConnections(): Promise<void> {
  await Promise.allSettled([
    notificationsQueue.close(),
    reportsQueue.close(),
    bulkImportsQueue.close(),
    analyticsQueue.close(),
    systemQueue.close(),
    pillarAIQueue.close(),
  ]);
  redis.disconnect();
}

export async function runDlqCli(argv: string[]): Promise<number> {
  const normalizedArgv = argv[0] === "--" ? argv.slice(1) : argv;
  const [command, ...rest] = normalizedArgv;
  if (!command || command === "--help" || command === "-h") {
    printUsage();
    return 0;
  }

  const queueArg = parseOptionalQueue(getFlagValue(rest, "--queue"));
  const jobId = getFlagValue(rest, "--job");
  const tenantId = getFlagValue(rest, "--tenant");
  const limitRaw = getFlagValue(rest, "--limit");
  const limit = limitRaw ? Number.parseInt(limitRaw, 10) : undefined;
  const exhaustedOnly = rest.includes("--exhausted");

  switch (command) {
    case "inspect": {
      const result = await dlqService.listDlqJobs({
        queueName: queueArg,
        tenantId,
        exhaustedOnly,
        limit,
      });
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      return 0;
    }
    case "alerts": {
      const alerts = await dlqService.listDlqAlerts({
        queueName: queueArg,
        tenantId,
        limit,
      });
      process.stdout.write(`${JSON.stringify({ alerts }, null, 2)}\n`);
      return 0;
    }
    case "retry": {
      if (!queueArg || !jobId) {
        throw new Error("retry requires --queue <name> and --job <id>");
      }
      const result = await dlqService.replayFailedJob(queueArg, jobId, {
        tenantId,
      });
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      return result.status === "replayed" ? 0 : 1;
    }
    case "retry-all": {
      if (!queueArg) {
        throw new Error("retry-all requires --queue <name>");
      }
      const result = await dlqService.replayFailedJobs(queueArg, {
        tenantId,
        limit,
        exhaustedOnly,
      });
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      return result.errors.length === 0 ? 0 : 1;
    }
    case "discard": {
      if (!queueArg || !jobId) {
        throw new Error("discard requires --queue <name> and --job <id>");
      }
      const result = await dlqService.discardFailedJob(queueArg, jobId, {
        tenantId,
      });
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      return result.status === "discarded" ? 0 : 1;
    }
    default:
      throw new Error(
        `Unknown command "${command}". Run with --help for usage.`,
      );
  }
}

const isDirectExecution =
  import.meta.url === `file://${process.argv[1]}` ||
  Boolean(process.argv[1]?.endsWith("dlq.ts")) ||
  Boolean(process.argv[1]?.endsWith("dlq.js"));

if (isDirectExecution) {
  runDlqCli(process.argv.slice(2))
    .then(async (exitCode) => {
      await closeConnections();
      process.exit(exitCode);
    })
    .catch(async (err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      process.stderr.write(`Error: ${message}\n`);
      await closeConnections();
      process.exit(1);
    });
}
