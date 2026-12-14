import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("REL-01: Production WAL Archiving, PITR & DR Drill Configuration", () => {
  const rootDir = path.resolve(__dirname, "../../../../..");
  const composeProdPath = path.join(rootDir, "docker-compose.prod.yml");
  const archiveWalPath = path.join(rootDir, "docker/postgres/archive-wal.sh");
  const shipWalPath = path.join(rootDir, "scripts/ship-wal.sh");
  const backupScriptPath = path.join(rootDir, "scripts/backup-db.sh");
  const restoreScriptPath = path.join(rootDir, "scripts/restore-db.sh");
  const drDrillWorkflowPath = path.join(
    rootDir,
    ".github/workflows/dr-drill.yml",
  );
  const runbookPath = path.join(
    rootDir,
    "docs/runbooks/database-backup-pitr-dr.md",
  );

  it("enables continuous WAL archiving and off-box WAL shipping in docker-compose.prod.yml", () => {
    const prodContent = fs.readFileSync(composeProdPath, "utf-8");

    const postgresBlock = prodContent.slice(
      prodContent.indexOf("container_name: pillar-db-prod"),
      prodContent.indexOf("container_name: pillar-pgbouncer-prod"),
    );

    expect(postgresBlock).toMatch(/wal_level=replica/);
    expect(postgresBlock).toMatch(/archive_mode=on/);
    expect(postgresBlock).toMatch(
      /archive_command=\/usr\/local\/bin\/archive-wal\.sh %p %f/,
    );
    expect(postgresBlock).toMatch(/archive_timeout=60s/);
    expect(postgresBlock).toMatch(/max_wal_senders=5/);
    expect(postgresBlock).toMatch(/wal_keep_size=512MB/);
    expect(postgresBlock).toContain(
      "postgres_archive:/var/lib/postgresql/archive",
    );
    expect(postgresBlock).toContain(
      "./docker/postgres/archive-wal.sh:/usr/local/bin/archive-wal.sh:ro",
    );

    const walShipperBlock = prodContent.slice(
      prodContent.indexOf("container_name: pillar-db-wal-shipper-prod"),
      prodContent.indexOf("container_name: pillar-redis-prod"),
    );

    const dbBackupBlock = prodContent.slice(
      prodContent.indexOf("container_name: pillar-db-backup-prod"),
      prodContent.indexOf("container_name: pillar-db-wal-shipper-prod"),
    );

    expect(dbBackupBlock).not.toContain("postgres-backup-local");
    expect(dbBackupBlock).toContain(
      "./scripts/backup-db.sh:/usr/local/bin/backup-db.sh:ro",
    );
    expect(dbBackupBlock).toContain(
      "./scripts/run-db-backups.sh:/usr/local/bin/run-db-backups.sh:ro",
    );
    expect(dbBackupBlock).toContain("postgres_backup_data:/backups");

    expect(walShipperBlock).toContain("postgres_archive:/wal-archive");
    expect(walShipperBlock).toContain("postgres_backup_data:/backups");
    expect(walShipperBlock).toContain("BACKUP_ARCHIVE_DIR: /backups");
    expect(walShipperBlock).toContain(
      "./scripts/ship-wal.sh:/usr/local/bin/ship-wal.sh:ro",
    );
    expect(walShipperBlock).toMatch(/WAL_ARCHIVE_SYNC_INTERVAL_SECONDS/);
    expect(walShipperBlock).toMatch(/BACKUP_DR_S3_BUCKET/);

    expect(prodContent).toMatch(
      /postgres_archive:\s*\n\s*name:\s*pillar-postgres-archive-prod/,
    );
  });

  it("uses atomic, idempotent WAL and DB backup archival with safe shipped-only local pruning", () => {
    const archiveWal = fs.readFileSync(archiveWalPath, "utf-8");
    expect(archiveWal).toContain("cmp -s");
    expect(archiveWal).toContain('TMP_FILE="${DEST_FILE}.tmp.$$"');
    expect(archiveWal).toContain('mv -f "${TMP_FILE}" "${DEST_FILE}"');

    const runBackupsPath = path.join(rootDir, "scripts/run-db-backups.sh");
    expect(fs.existsSync(runBackupsPath)).toBe(true);
    const runBackups = fs.readFileSync(runBackupsPath, "utf-8");
    expect(runBackups).toContain('--mode "${mode}"');
    expect(runBackups).toContain('run_and_publish_backup "basebackup"');
    expect(runBackups).toContain('run_and_publish_backup "dump"');
    expect(runBackups).toContain("STAGING_DIR=");

    const shipWal = fs.readFileSync(shipWalPath, "utf-8");
    expect(shipWal).toContain("--sse AES256");
    expect(shipWal).toContain("DR_S3_BUCKET");
    expect(shipWal).toContain('pass "env:BACKUP_ENCRYPTION_KEY"');
    expect(shipWal).not.toMatch(/-pass\s+pass:/);
    expect(shipWal).toContain(".done");
    expect(shipWal).toContain("BACKUP_AWS_ACCESS_KEY_ID");
    expect(shipWal).toContain("AWS_REQUEST_CHECKSUM_CALCULATION");
    expect(shipWal).toContain("AWS_RESPONSE_CHECKSUM_VALIDATION");
    expect(shipWal).toContain("run_backup_sync_cycle");
    expect(shipWal).toContain("basebackups/");
    expect(shipWal).toContain("backups/");
  });

  it("supports physical pg_basebackup, pgvector verification, and PITR target recovery", () => {
    const backupScript = fs.readFileSync(backupScriptPath, "utf-8");
    expect(backupScript).toContain("pg_basebackup");
    expect(backupScript).toContain("--mode basebackup");
    expect(backupScript).toContain("BACKUP_DR_S3_BUCKET");
    expect(backupScript).toContain('"env:BACKUP_ENCRYPTION_KEY"');
    expect(backupScript).not.toMatch(/-pass\s+pass:/);
    expect(backupScript).toContain("AWS_REQUEST_CHECKSUM_CALCULATION");
    expect(backupScript).toContain("AWS_RESPONSE_CHECKSUM_VALIDATION");

    const restoreScript = fs.readFileSync(restoreScriptPath, "utf-8");
    expect(restoreScript).toContain("pgvector/pgvector:pg16");
    expect(restoreScript).toContain("--pitr-target");
    expect(restoreScript).toContain("recovery.signal");
    expect(restoreScript).toContain("pg_is_in_recovery()");
    expect(restoreScript).toContain('"env:BACKUP_ENCRYPTION_KEY"');
    expect(restoreScript).not.toMatch(/-pass\s+pass:/);
    expect(restoreScript).toContain("AWS_REQUEST_CHECKSUM_CALCULATION");
    expect(restoreScript).toContain("AWS_RESPONSE_CHECKSUM_VALIDATION");
  });

  it("defines scheduled weekly DR & PITR verification workflow and DR runbook", () => {
    const drWorkflow = fs.readFileSync(drDrillWorkflowPath, "utf-8");
    expect(drWorkflow).toMatch(/cron:\s*"0 4 \* \* 0"/);
    expect(drWorkflow).toContain("workflow_dispatch");
    expect(drWorkflow).toContain("--pitr-target");
    expect(drWorkflow).toContain("--verify-only");

    const runbook = fs.readFileSync(runbookPath, "utf-8");
    expect(runbook).toContain("RPO");
    expect(runbook).toContain("RTO");
    expect(runbook).toContain("INFRA-01");
  });
});
