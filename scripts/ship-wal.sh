#!/usr/bin/env bash
# =============================================================================
# Pillar — Continuous Off-Box WAL Shipper (REL-01)
# =============================================================================
# Watches /wal-archive (PostgreSQL archive_command output), compresses and
# optionally encrypts completed WAL segments (AES-256-CBC PBKDF2), generates
# SHA-256 checksums, and ships them to primary S3 + optional DR S3 bucket to
# maintain RPO <= 5 minutes.
#
# Usage:
#   ./scripts/ship-wal.sh            # Continuous daemon loop (default)
#   ./scripts/ship-wal.sh --once     # Single pass (for cron / tests)
# =============================================================================

set -euo pipefail

WAL_ARCHIVE_DIR="${WAL_ARCHIVE_DIR:-/wal-archive}"
SHIPPED_MARKER_DIR="${WAL_ARCHIVE_DIR}/.shipped"
BACKUP_ARCHIVE_DIR="${BACKUP_ARCHIVE_DIR:-}"
BACKUP_SHIPPED_MARKER_DIR="${BACKUP_ARCHIVE_DIR}/.shipped"
SYNC_INTERVAL="${WAL_ARCHIVE_SYNC_INTERVAL_SECONDS:-60}"
LOCAL_RETENTION_MINUTES="${WAL_LOCAL_RETENTION_MINUTES:-1440}"
BACKUP_LOCAL_RETENTION_DAYS="${BACKUP_LOCAL_RETENTION_DAYS:-2}"
S3_BUCKET="${BACKUP_S3_BUCKET:-}"
S3_PREFIX="${BACKUP_WAL_S3_PREFIX:-wal}"
AWS_REGION="${AWS_REGION:-us-east-1}"
S3_ENDPOINT="${AWS_S3_ENDPOINT:-}"
DR_S3_BUCKET="${BACKUP_DR_S3_BUCKET:-}"
DR_AWS_REGION="${BACKUP_DR_AWS_REGION:-us-west-2}"
ENCRYPTION_KEY="${BACKUP_ENCRYPTION_KEY:-}"
RUN_ONCE=false

if [[ -n "${BACKUP_AWS_ACCESS_KEY_ID:-}" ]] && [[ -z "${AWS_ACCESS_KEY_ID:-}" ]]; then
  export AWS_ACCESS_KEY_ID="${BACKUP_AWS_ACCESS_KEY_ID}"
fi
if [[ -n "${BACKUP_AWS_SECRET_ACCESS_KEY:-}" ]] && [[ -z "${AWS_SECRET_ACCESS_KEY:-}" ]]; then
  export AWS_SECRET_ACCESS_KEY="${BACKUP_AWS_SECRET_ACCESS_KEY}"
fi
if [[ -n "${S3_ENDPOINT}" ]]; then
  export AWS_REQUEST_CHECKSUM_CALCULATION="${AWS_REQUEST_CHECKSUM_CALCULATION:-when_required}"
  export AWS_RESPONSE_CHECKSUM_VALIDATION="${AWS_RESPONSE_CHECKSUM_VALIDATION:-when_required}"
fi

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
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [wal-shipper] $*"
}

upload_artifact() {
  local local_file="$1"
  local remote_key="$2"
  local bucket="$3"
  local region="$4"

  local aws_args=()
  if [[ -n "${S3_ENDPOINT}" ]]; then
    aws_args+=("--endpoint-url" "${S3_ENDPOINT}")
  fi

  aws s3 cp "${local_file}" "s3://${bucket}/${remote_key}" \
    --region "${region}" \
    --sse AES256 \
    "${aws_args[@]}" >/dev/null
}

ship_single_wal() {
  local wal_path="$1"
  local wal_name
  wal_name="$(basename "${wal_path}")"
  local marker_file="${SHIPPED_MARKER_DIR}/${wal_name}.done"

  # Already shipped cleanly in an earlier cycle
  if [[ -f "${marker_file}" ]]; then
    return 0
  fi

  if [[ -z "${S3_BUCKET}" ]]; then
    return 0
  fi

  local work_dir
  work_dir="$(mktemp -d)"

  local rc=0
  (
    local payload_file="${work_dir}/${wal_name}.gz"
    gzip -c -6 "${wal_path}" > "${payload_file}"

    local remote_ext="gz"
    if [[ -n "${ENCRYPTION_KEY}" ]]; then
      local enc_file="${payload_file}.enc"
      openssl enc -aes-256-cbc -salt -pbkdf2 -iter 100000 \
        -pass "env:BACKUP_ENCRYPTION_KEY" \
        -in "${payload_file}" -out "${enc_file}"
      rm -f "${payload_file}"
      payload_file="${enc_file}"
      remote_ext="gz.enc"
    fi

    local checksum_file="${payload_file}.sha256"
    sha256sum "${payload_file}" | awk '{print $1}' > "${checksum_file}"

    local remote_base="${S3_PREFIX}/${wal_name}.${remote_ext}"
    upload_artifact "${payload_file}" "${remote_base}" "${S3_BUCKET}" "${AWS_REGION}"
    upload_artifact "${checksum_file}" "${remote_base}.sha256" "${S3_BUCKET}" "${AWS_REGION}"

    if [[ -n "${DR_S3_BUCKET}" ]]; then
      upload_artifact "${payload_file}" "${remote_base}" "${DR_S3_BUCKET}" "${DR_AWS_REGION}"
      upload_artifact "${checksum_file}" "${remote_base}.sha256" "${DR_S3_BUCKET}" "${DR_AWS_REGION}"
    fi

    date -u +"%Y-%m-%dT%H:%M:%SZ" > "${marker_file}"
    log "Shipped WAL ${wal_name} -> s3://${S3_BUCKET}/${remote_base}${DR_S3_BUCKET:+ (replicated to s3://${DR_S3_BUCKET})}"
  ) || rc=$?

  rm -rf "${work_dir}"
  return "${rc}"
}

prune_shipped_wal() {
  if [[ -z "${S3_BUCKET}" ]]; then
    return 0
  fi

  # Prune local WAL files older than LOCAL_RETENTION_MINUTES ONLY when a shipped
  # marker confirms off-box durability.
  while IFS= read -r -d '' marker; do
    local base_name
    base_name="$(basename "${marker}" .done)"
    local wal_path="${WAL_ARCHIVE_DIR}/${base_name}"
    if [[ ! -f "${wal_path}" ]]; then
      rm -f "${marker}"
      continue
    fi
    if find "${wal_path}" -mmin "+${LOCAL_RETENTION_MINUTES}" -print -quit | grep -q .; then
      rm -f "${wal_path}" "${marker}"
    fi
  done < <(find "${SHIPPED_MARKER_DIR}" -maxdepth 1 -type f -name '*.done' -print0 2>/dev/null || true)
}

resolve_backup_remote_subdir() {
  local backup_name="$1"
  local ts
  if [[ "${backup_name}" =~ _([0-9]{8}_[0-9]{6})\.(sql\.gz|basebackup\.tar\.gz)(\.enc)?$ ]]; then
    ts="${BASH_REMATCH[1]}"
  else
    ts="$(date -u +"%Y%m%d_%H%M%S")"
  fi

  if [[ "${backup_name}" == *.basebackup.tar.gz* ]]; then
    echo "basebackups/${ts}"
  else
    echo "backups/${ts}"
  fi
}

ship_single_backup() {
  local backup_path="$1"
  local backup_name
  backup_name="$(basename "${backup_path}")"
  local checksum_path="${backup_path}.sha256"
  local marker_file="${BACKUP_SHIPPED_MARKER_DIR}/${backup_name}.done"

  if [[ -f "${marker_file}" ]] || [[ -z "${S3_BUCKET}" ]]; then
    return 0
  fi

  # Wait for atomic .sha256 publication before uploading the archive.
  if [[ ! -f "${checksum_path}" ]]; then
    return 0
  fi

  local remote_subdir
  remote_subdir="$(resolve_backup_remote_subdir "${backup_name}")"
  local remote_key="${remote_subdir}/${backup_name}"

  upload_artifact "${backup_path}" "${remote_key}" "${S3_BUCKET}" "${AWS_REGION}"
  upload_artifact "${checksum_path}" "${remote_key}.sha256" "${S3_BUCKET}" "${AWS_REGION}"

  if [[ -n "${DR_S3_BUCKET}" ]]; then
    upload_artifact "${backup_path}" "${remote_key}" "${DR_S3_BUCKET}" "${DR_AWS_REGION}"
    upload_artifact "${checksum_path}" "${remote_key}.sha256" "${DR_S3_BUCKET}" "${DR_AWS_REGION}"
  fi

  date -u +"%Y-%m-%dT%H:%M:%SZ" > "${marker_file}"
  log "Shipped DB backup ${backup_name} -> s3://${S3_BUCKET}/${remote_key}${DR_S3_BUCKET:+ (replicated to s3://${DR_S3_BUCKET})}"
}

prune_shipped_backups() {
  if [[ -z "${S3_BUCKET}" ]] || [[ -z "${BACKUP_ARCHIVE_DIR}" ]] || [[ ! -d "${BACKUP_ARCHIVE_DIR}" ]]; then
    return 0
  fi

  if ! [[ "${BACKUP_LOCAL_RETENTION_DAYS}" =~ ^[0-9]+$ ]] || [[ "${BACKUP_LOCAL_RETENTION_DAYS}" -le 0 ]]; then
    return 0
  fi

  local retention_minutes=$((BACKUP_LOCAL_RETENTION_DAYS * 1440))
  while IFS= read -r -d '' marker; do
    local base_name
    base_name="$(basename "${marker}" .done)"
    local backup_path="${BACKUP_ARCHIVE_DIR}/${base_name}"
    if [[ ! -f "${backup_path}" ]]; then
      rm -f "${marker}"
      continue
    fi
    if find "${backup_path}" -mmin "+${retention_minutes}" -print -quit | grep -q .; then
      rm -f "${backup_path}" "${backup_path}.sha256" "${marker}"
    fi
  done < <(find "${BACKUP_SHIPPED_MARKER_DIR}" -maxdepth 1 -type f -name '*.done' -print0 2>/dev/null || true)
}

run_backup_sync_cycle() {
  if [[ -z "${BACKUP_ARCHIVE_DIR}" ]] || [[ ! -d "${BACKUP_ARCHIVE_DIR}" ]] || [[ -z "${S3_BUCKET}" ]]; then
    return 0
  fi

  mkdir -p "${BACKUP_SHIPPED_MARKER_DIR}"

  while IFS= read -r -d '' backup_file; do
    ship_single_backup "${backup_file}"
  done < <(find "${BACKUP_ARCHIVE_DIR}" -maxdepth 1 -type f \( -name '*.sql.gz' -o -name '*.sql.gz.enc' -o -name '*.basebackup.tar.gz' -o -name '*.basebackup.tar.gz.enc' \) -print0 | sort -z)

  prune_shipped_backups
}

run_sync_cycle() {
  mkdir -p "${WAL_ARCHIVE_DIR}" "${SHIPPED_MARKER_DIR}"

  if [[ -z "${S3_BUCKET}" ]]; then
    log "BACKUP_S3_BUCKET not set; WAL segments retained locally in ${WAL_ARCHIVE_DIR}"
    return 0
  fi

  # Match standard PostgreSQL 24-hex WAL segments, .history, and .backup labels;
  # skip in-flight *.tmp.* files created by archive-wal.sh.
  while IFS= read -r -d '' wal_file; do
    local name
    name="$(basename "${wal_file}")"
    if [[ "${name}" == *.tmp.* ]]; then
      continue
    fi
    if [[ "${name}" =~ ^[0-9A-Fa-f]{24}(\.[0-9A-Fa-f]{8}\.backup|\.partial)?$ ]] || [[ "${name}" =~ ^[0-9A-Fa-f]{8}\.history$ ]]; then
      ship_single_wal "${wal_file}"
    fi
  done < <(find "${WAL_ARCHIVE_DIR}" -maxdepth 1 -type f -print0 | sort -z)

  prune_shipped_wal
  run_backup_sync_cycle
}

main() {
  log "Starting WAL shipper (interval=${SYNC_INTERVAL}s, bucket=${S3_BUCKET:-local-only}, dr_bucket=${DR_S3_BUCKET:-none})"

  if [[ "${RUN_ONCE}" == "true" ]]; then
    run_sync_cycle
    exit 0
  fi

  while true; do
    if ! run_sync_cycle; then
      log "WARNING: WAL sync cycle encountered an error; will retry in ${SYNC_INTERVAL}s" >&2
    fi
    sleep "${SYNC_INTERVAL}"
  done
}

main
