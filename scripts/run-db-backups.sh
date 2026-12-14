#!/usr/bin/env bash
# =============================================================================
# Pillar — Automated Logical & Physical Backup Scheduler (GAP-1 / REL-01)
# =============================================================================
# Runs scheduled logical dumps (--mode dump) and physical PITR base backups
# (--mode basebackup) via scripts/backup-db.sh into a staging directory before
# atomically publishing completed, encrypted, SHA-256 checksummed bundles into
# /backups for off-box upload by db-wal-shipper.
# =============================================================================

set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/backups}"
STAGING_DIR="${BACKUP_DIR}/.staging"
BACKUP_SCRIPT="${BACKUP_SCRIPT:-/usr/local/bin/backup-db.sh}"
POSTGRES_HOST="${POSTGRES_HOST:-postgres}"
POSTGRES_PORT="${POSTGRES_PORT:-5432}"
POSTGRES_USER="${POSTGRES_USER:-postgres}"
POSTGRES_DB="${POSTGRES_DB:-pillar}"
BACKUP_INTERVAL_SECONDS="${BACKUP_INTERVAL_SECONDS:-86400}"       # 24h logical dumps
BASEBACKUP_INTERVAL_SECONDS="${BASEBACKUP_INTERVAL_SECONDS:-604800}" # 7d PITR basebackups
CHECK_INTERVAL_SECONDS="${BACKUP_CHECK_INTERVAL_SECONDS:-3600}"
RUN_ONCE=false

while [[ $# -gt 0 ]]; do
  case "$1" in
    --once)
      RUN_ONCE=true
      shift
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

log() {
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [db-backup] $*"
}

wait_for_postgres() {
  until pg_isready -h "${POSTGRES_HOST}" -p "${POSTGRES_PORT}" -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" >/dev/null 2>&1; do
    log "Waiting for PostgreSQL at ${POSTGRES_HOST}:${POSTGRES_PORT}..."
    sleep 5
  done
}

read_last_epoch() {
  local stamp_file="$1"
  if [[ -f "${stamp_file}" ]]; then
    local val
    val="$(tr -d '[:space:]' < "${stamp_file}")"
    if [[ "${val}" =~ ^[0-9]+$ ]]; then
      echo "${val}"
      return 0
    fi
  fi
  echo "0"
}

run_and_publish_backup() {
  local mode="$1"
  local stamp_file="$2"

  rm -rf "${STAGING_DIR}"
  mkdir -p "${STAGING_DIR}" "${BACKUP_DIR}"

  # Clear BACKUP_S3_BUCKET inside backup-db.sh because db-wal-shipper handles
  # off-box S3/R2 uploads from /backups without duplicating AWS CLI inside postgres image.
  BACKUP_DIR="${STAGING_DIR}" \
  BACKUP_S3_BUCKET="" \
  BACKUP_DR_S3_BUCKET="" \
  BACKUP_KEEP_DAYS=0 \
    bash "${BACKUP_SCRIPT}" --mode "${mode}"

  # Publish data archive first, then .sha256 sidecar, so db-wal-shipper never observes
  # a partially moved backup artifact.
  local published=0
  while IFS= read -r -d '' artifact; do
    local base_name
    base_name="$(basename "${artifact}")"
    mv -f "${artifact}" "${BACKUP_DIR}/${base_name}"
    if [[ -f "${artifact}.sha256" ]]; then
      mv -f "${artifact}.sha256" "${BACKUP_DIR}/${base_name}.sha256"
    fi
    published=$((published + 1))
  done < <(find "${STAGING_DIR}" -maxdepth 1 -type f \( -name '*.sql.gz' -o -name '*.sql.gz.enc' -o -name '*.basebackup.tar.gz' -o -name '*.basebackup.tar.gz.enc' \) -print0)

  rm -rf "${STAGING_DIR}"

  if [[ "${published}" -eq 0 ]]; then
    log "ERROR: ${mode} backup completed without producing any publishable artifact." >&2
    return 1
  fi

  date +%s > "${stamp_file}"
  log "Published ${mode} backup artifact(s) to ${BACKUP_DIR}."
}

run_cycle() {
  mkdir -p "${BACKUP_DIR}"
  wait_for_postgres

  local now_epoch
  now_epoch="$(date +%s)"

  local last_basebackup
  last_basebackup="$(read_last_epoch "${BACKUP_DIR}/.last_basebackup_at")"
  if (( now_epoch - last_basebackup >= BASEBACKUP_INTERVAL_SECONDS )); then
    run_and_publish_backup "basebackup" "${BACKUP_DIR}/.last_basebackup_at"
  fi

  local last_dump
  last_dump="$(read_last_epoch "${BACKUP_DIR}/.last_dump_at")"
  if (( now_epoch - last_dump >= BACKUP_INTERVAL_SECONDS )); then
    run_and_publish_backup "dump" "${BACKUP_DIR}/.last_dump_at"
  fi
}

main() {
  log "Starting scheduled DB backup runner (dump_interval=${BACKUP_INTERVAL_SECONDS}s, basebackup_interval=${BASEBACKUP_INTERVAL_SECONDS}s)"

  if [[ "${RUN_ONCE}" == "true" ]]; then
    run_cycle
    exit 0
  fi

  while true; do
    if ! run_cycle; then
      log "WARNING: Backup cycle failed; retrying in 60s" >&2
      sleep 60
      continue
    fi
    sleep "${CHECK_INTERVAL_SECONDS}"
  done
}

main
