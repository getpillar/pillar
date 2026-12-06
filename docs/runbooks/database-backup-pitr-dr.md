# Database Backup, WAL Archiving & PITR Disaster Recovery Runbook (REL-01)

## Recovery Objectives

| Metric                             | Target                    | Enforcement Mechanism                                                                                                                                                                                                   |
| ---------------------------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **RPO** (Recovery Point Objective) | `<= 5 minutes`            | PostgreSQL `archive_mode=on`, `archive_timeout=60s`, atomic `archive-wal.sh`, `db-wal-shipper` syncing WAL segments every `60s` (`WAL_ARCHIVE_SYNC_INTERVAL_SECONDS`) to encrypted S3 + optional cross-region DR bucket |
| **RTO** (Recovery Time Objective)  | `<= 30 minutes` (`1800s`) | Automated `pg_basebackup` + WAL replay via `scripts/restore-db.sh`, verified weekly in `.github/workflows/dr-drill.yml`                                                                                                 |

---

## Architecture Overview

1. **Continuous WAL Archiving (`docker-compose.prod.yml` `postgres`)**:
   - PostgreSQL 16 (`pgvector/pgvector:pg16`) runs with:
     - `wal_level=replica`
     - `archive_mode=on`
     - `archive_command=/usr/local/bin/archive-wal.sh %p %f`
     - `archive_timeout=60s`
     - `max_wal_senders=5`
     - `wal_keep_size=512MB`
   - [archive-wal.sh](../../docker/postgres/archive-wal.sh) writes atomically via `.tmp.<pid>` + `sync` + `mv` into the persistent `postgres_archive` volume and verifies idempotency with byte-level `cmp -s`.
2. **Off-Box Encrypted WAL Shipping (`db-wal-shipper`)**:
   - [ship-wal.sh](../../scripts/ship-wal.sh) runs continuously inside `pillar-db-wal-shipper-prod` (`amazon/aws-cli:2`).
   - Completed WAL segments are compressed (`gzip`), optionally encrypted (`AES-256-CBC` PBKDF2 with `BACKUP_ENCRYPTION_KEY`), checksummed (`.sha256`), and uploaded with `--sse AES256` to:
     - Primary S3: `s3://$BACKUP_S3_BUCKET/wal/...`
     - Optional Cross-Region DR S3: `s3://$BACKUP_DR_S3_BUCKET/wal/...` (`BACKUP_DR_AWS_REGION`)
   - Local WAL files older than `WAL_LOCAL_RETENTION_MINUTES` (default `1440` min / 24h) are pruned **only** after `.shipped/<segment>.done` confirms off-box upload.
3. **Physical Base Backups & Logical Dumps (`scripts/backup-db.sh`)**:
   - **Logical daily snapshots** (`db-backup` + `./scripts/backup-db.sh --mode dump`): `.sql.gz[.enc]` + `.sha256` -> `s3://$BACKUP_S3_BUCKET/backups/<timestamp>/`.
   - **Physical PITR base backups** (`./scripts/backup-db.sh --mode basebackup`): `pg_basebackup -Ft -z -X fetch -c fast` bundle `.basebackup.tar.gz[.enc]` + `.sha256` -> `s3://$BACKUP_S3_BUCKET/basebackups/<timestamp>/`.

---

## Operational Procedures

### 1. Trigger an On-Demand Backup

```bash
# Physical PITR base backup (run before major migrations or weekly via host cron)
./scripts/backup-db.sh --mode basebackup

# Logical compressed pg_dump backup
./scripts/backup-db.sh --mode dump
```

### 2. Verify Backup Integrity Without Touching Production (`--verify-only`)

```bash
# Logical dump verification inside ephemeral pgvector/pgvector:pg16 container
./scripts/restore-db.sh --verify-only

# Physical PITR replay verification to an exact UTC timestamp
./scripts/restore-db.sh \
  --verify-only \
  --pitr-target "2026-12-06 10:15:00 UTC" \
  --basebackup "s3://${BACKUP_S3_BUCKET}/basebackups/<timestamp>/<file>.basebackup.tar.gz.enc" \
  --wal-dir "s3://${BACKUP_S3_BUCKET}/wal"
```

### 3. Perform Live Point-in-Time Recovery (PITR)

1. Stop application writers (`api`, `worker`, `pillar-ai`, `pgbouncer`):
   ```bash
   docker compose -f docker-compose.prod.yml stop api worker pillar-ai pgbouncer
   ```
2. Stage and replay the verified PITR PGDATA directory:
   ```bash
   ./scripts/restore-db.sh \
     --pitr-target "YYYY-MM-DD HH:MM:SS UTC" \
     --basebackup "s3://${BACKUP_S3_BUCKET}/basebackups/<timestamp>/<file>.basebackup.tar.gz.enc" \
     --wal-dir "s3://${BACKUP_S3_BUCKET}/wal" \
     --pitr-output-dir /var/tmp/pillar-pitr-pgdata
   ```
3. Snapshot/preserve the damaged `postgres_data` volume, copy `/var/tmp/pillar-pitr-pgdata` into the recovery `postgres_data` mount with WAL replay dir mounted at `/wal-restore`, and start PostgreSQL until `SELECT NOT pg_is_in_recovery();` returns `t`.
4. Ensure runtime least-privilege role (`pillar_app`, `NOBYPASSRLS`) and restart application services:
   ```bash
   docker compose -f docker-compose.prod.yml up -d postgres
   docker compose -f docker-compose.prod.yml exec -T postgres bash /docker-entrypoint-initdb.d/01-init-app-role.sh
   docker compose -f docker-compose.prod.yml up -d
   ```

---

## Infrastructure & External Validation Boundary (`INFRA-01`)

- This repository configures continuous WAL archiving, encrypted S3/DR WAL shipping, physical `pg_basebackup` + PITR scripts, and weekly automated restore drills in [dr-drill.yml](../../.github/workflows/dr-drill.yml).
- **External / Cloud Provisioning (`INFRA-01`)**: Migrating from single-host Docker PostgreSQL to managed **AWS RDS PostgreSQL Multi-AZ** with automated cross-region snapshots, configuring live S3 bucket versioning/CRR policies, and executing a live production game-day failover drill require cloud infrastructure access outside the codebase.
