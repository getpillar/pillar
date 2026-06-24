# Automated Database Backups & Point-in-Time Recovery (PITR)

This document outlines the backup strategy implemented for the local/development Docker compose stack. **Note: For production, we utilize Managed Database services (like AWS RDS or Supabase) which handle WAL archiving and automated backups inherently.**

## 1. Automated Nightly Backups (`pg_dump`)

We use the `prodrigestivill/postgres-backup-local` image to automate standard `pg_dump` execution.

### How it works

- The `db-backup` container runs on a cron schedule (`SCHEDULE=@daily`).
- Backups are stored in the `postgres_backups` Docker volume.
- Retention is automatically managed:
  - Last 7 days (`BACKUP_KEEP_DAYS=7`)
  - Last 4 weeks (`BACKUP_KEEP_WEEKS=4`)
  - Last 6 months (`BACKUP_KEEP_MONTHS=6`)

### Restoring from a `pg_dump` file

If you need to restore a local development database to a previous dump:

1. Identify the backup file inside the volume:
   ```bash
   docker exec -it pillar-db-backup ls -la /backups
   ```
2. Unzip and restore it directly into the Postgres container:
   ```bash
   # Replace `backup_file.sql.gz` with the actual filename
   docker exec -i pillar-db-backup zcat /backups/backup_file.sql.gz | docker exec -i pillar-db psql -U postgres -d pillar
   ```

## 2. Write-Ahead Logging (WAL) & Point-in-Time Recovery

In addition to nightly dumps, the `postgres` container is configured to archive Write-Ahead Logs (WAL) continuously.

- **`wal_level=replica`**: Ensures enough data is written to the WAL to support replication and PITR.
- **`archive_mode=on`**: Enables archiving.
- **`archive_command=cp %p /var/lib/postgresql/archive/%f`**: Copies completed WAL segments into the `postgres_archive` volume.

### Performing Point-in-Time Recovery (PITR)

If a disaster occurs and you need to restore the database to an _exact second_ (e.g., right before an accidental `DELETE` query), you combine the most recent nightly backup with the WAL archives.

1. **Stop the current database** and prevent new connections:
   ```bash
   docker compose stop api web
   ```
2. **Restore the base backup**:
   Clear the existing data directory and restore the most recent `pg_dump` file (see Section 1).
3. **Configure Recovery**:
   Create a `recovery.signal` file in the Postgres data directory:
   ```bash
   docker exec pillar-db touch /var/lib/postgresql/data/recovery.signal
   ```
4. **Set the Recovery Target**:
   Edit `postgresql.conf` (or start the container with these commands) to specify where to pull the WAL archives from and what time to recover to:
   ```properties
   restore_command = 'cp /var/lib/postgresql/archive/%f %p'
   recovery_target_time = '2026-06-23 10:00:00 UTC'
   ```
5. **Restart Postgres**:
   ```bash
   docker compose restart postgres
   ```
   Postgres will enter recovery mode, replay the WAL files up to the target time, and then resume normal operations!
