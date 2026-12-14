#!/usr/bin/env bash
# Pillar - Disaster Recovery & Database Restoration Tool (REL-01)
# Supports:
#   1. Logical SQL dump restoration & ephemeral --verify-only smoke tests
#   2. Physical Point-in-Time Recovery (PITR) using pg_basebackup + archived WAL
#      segments (local dir or S3) up to --pitr-target

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

# Load root .env if present and variables are not already exported
if [ -f "${ROOT_DIR}/.env" ]; then
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line//$'\r'/}"
    [[ "$line" =~ ^[[:space:]]*# ]] && continue
    [[ -z "${line//[[:space:]]/}" ]] && continue
    if [[ "$line" =~ ^([a-zA-Z_][a-zA-Z0-9_]*)=(.*)$ ]]; then
      key="${BASH_REMATCH[1]}"
      val="${BASH_REMATCH[2]}"
      val="${val%\"}"
      val="${val#\"}"
      val="${val%\'}"
      val="${val#\'}"
      if [ -z "${!key:-}" ]; then
        export "${key}=${val}"
      fi
    fi
  done < "${ROOT_DIR}/.env"
fi

# Defaults
VERIFY_ONLY=false
FORCE=false
SPECIFIED_FILE=""
PITR_TARGET=""
BASEBACKUP_SPEC=""
WAL_SOURCE_SPEC=""
PITR_OUTPUT_DIR=""
TEMP_DIR=""
CONTAINER_NAME=""
PG_IMAGE="${POSTGRES_VERIFY_IMAGE:-pgvector/pgvector:pg16}"

cleanup() {
  if [ -n "${CONTAINER_NAME}" ] && command -v docker >/dev/null 2>&1; then
    docker rm -f "${CONTAINER_NAME}" >/dev/null 2>&1 || true
  fi
  if [ -n "${TEMP_DIR}" ] && [ -d "${TEMP_DIR}" ]; then
    rm -rf "${TEMP_DIR}"
  fi
}
trap cleanup EXIT

# Parse CLI Flags
while [[ $# -gt 0 ]]; do
  case "$1" in
    --verify-only)
      VERIFY_ONLY=true
      shift
      ;;
    --force|-y)
      FORCE=true
      shift
      ;;
    --file)
      SPECIFIED_FILE="${2:-}"
      shift 2
      ;;
    --pitr-target)
      PITR_TARGET="${2:-}"
      shift 2
      ;;
    --basebackup)
      BASEBACKUP_SPEC="${2:-}"
      shift 2
      ;;
    --wal-dir)
      WAL_SOURCE_SPEC="${2:-}"
      shift 2
      ;;
    --pitr-output-dir)
      PITR_OUTPUT_DIR="${2:-}"
      shift 2
      ;;
    --help|-h)
      cat <<EOF
Usage: $0 [OPTIONS]

Logical Dump Modes:
  --verify-only               Spin up ephemeral ${PG_IMAGE} container to test restore & schema integrity
  --file <path-or-s3-uri>     Path to .sql.gz or .sql.gz.enc file (defaults to latest local or S3)
  --force, -y                 Bypass interactive confirmation for live database restore

Point-in-Time Recovery (PITR) Modes:
  --pitr-target <timestamp>   Target recovery time in UTC (e.g. "2026-12-06 10:15:00 UTC")
  --basebackup <path-or-s3>   Base backup bundle (.basebackup.tar.gz[.enc])
  --wal-dir <path-or-s3>      Directory or s3://bucket/wal prefix containing archived WAL segments
  --pitr-output-dir <dir>     Target PGDATA staging directory when preparing non-ephemeral PITR
EOF
      exit 0
      ;;
    *)
      echo "Unknown flag: $1" >&2
      exit 1
      ;;
  esac
done

BACKUP_DIR="${BACKUP_DIR:-${ROOT_DIR}/backups}"
BACKUP_S3_BUCKET="${BACKUP_S3_BUCKET:-}"
AWS_REGION="${AWS_REGION:-us-east-1}"
AWS_S3_ENDPOINT="${AWS_S3_ENDPOINT:-}"
BACKUP_ENCRYPTION_KEY="${BACKUP_ENCRYPTION_KEY:-}"
POSTGRES_HOST="${POSTGRES_HOST:-localhost}"
POSTGRES_PORT="${POSTGRES_PORT:-5432}"
POSTGRES_USER="${POSTGRES_USER:-postgres}"
POSTGRES_DB="${POSTGRES_DB:-pillar}"
POSTGRES_PASSWORD="${POSTGRES_PASSWORD:-}"

if [ -n "${BACKUP_AWS_ACCESS_KEY_ID:-}" ] && [ -z "${AWS_ACCESS_KEY_ID:-}" ]; then
  export AWS_ACCESS_KEY_ID="${BACKUP_AWS_ACCESS_KEY_ID}"
fi
if [ -n "${BACKUP_AWS_SECRET_ACCESS_KEY:-}" ] && [ -z "${AWS_SECRET_ACCESS_KEY:-}" ]; then
  export AWS_SECRET_ACCESS_KEY="${BACKUP_AWS_SECRET_ACCESS_KEY}"
fi
if [ -n "${AWS_S3_ENDPOINT}" ]; then
  export AWS_REQUEST_CHECKSUM_CALCULATION="${AWS_REQUEST_CHECKSUM_CALCULATION:-when_required}"
  export AWS_RESPONSE_CHECKSUM_VALIDATION="${AWS_RESPONSE_CHECKSUM_VALIDATION:-when_required}"
fi

TEMP_DIR="$(mktemp -d 2>/dev/null || mktemp -d -t 'pillar-restore')"

s3_cp() {
  local src="$1"
  local dst="$2"
  local extra_args=()
  if [ -n "${AWS_S3_ENDPOINT}" ]; then
    extra_args+=(--endpoint-url "${AWS_S3_ENDPOINT}")
  fi
  aws s3 cp "${src}" "${dst}" --region "${AWS_REGION}" "${extra_args[@]}"
}

s3_sync() {
  local src="$1"
  local dst="$2"
  local extra_args=()
  if [ -n "${AWS_S3_ENDPOINT}" ]; then
    extra_args+=(--endpoint-url "${AWS_S3_ENDPOINT}")
  fi
  aws s3 sync "${src}" "${dst}" --region "${AWS_REGION}" "${extra_args[@]}"
}

s3_ls() {
  local target="$1"
  local extra_args=()
  if [ -n "${AWS_S3_ENDPOINT}" ]; then
    extra_args+=(--endpoint-url "${AWS_S3_ENDPOINT}")
  fi
  aws s3 ls "${target}" --recursive --region "${AWS_REGION}" "${extra_args[@]}"
}

verify_sha256_if_present() {
  local artifact="$1"
  local checksum_file="${artifact}.sha256"
  if [ ! -f "${checksum_file}" ]; then
    return 0
  fi

  echo "Verifying SHA-256 checksum for $(basename "${artifact}")..."
  local expected actual=""
  expected="$(cut -d' ' -f1 < "${checksum_file}")"
  if command -v sha256sum >/dev/null 2>&1; then
    actual="$(sha256sum "${artifact}" | cut -d' ' -f1)"
  elif command -v shasum >/dev/null 2>&1; then
    actual="$(shasum -a 256 "${artifact}" | cut -d' ' -f1)"
  fi

  if [ "${expected}" != "${actual}" ]; then
    echo "Checksum Mismatch on ${artifact}!" >&2
    echo "Expected: ${expected}" >&2
    echo "Actual:   ${actual}" >&2
    exit 1
  fi
  echo "Checksum verified: ${actual}"
}

decrypt_if_needed() {
  local input_file="$1"
  local output_file="$2"
  if [[ "${input_file}" != *.enc ]]; then
    cp "${input_file}" "${output_file}"
    return 0
  fi
  if [ -z "${BACKUP_ENCRYPTION_KEY}" ]; then
    echo "Error: Artifact ${input_file} is encrypted (.enc) but BACKUP_ENCRYPTION_KEY is not set." >&2
    exit 1
  fi
  export BACKUP_ENCRYPTION_KEY
  openssl enc -d -aes-256-cbc -salt -pbkdf2 -iter 100000 \
    -in "${input_file}" \
    -out "${output_file}" \
    -pass "env:BACKUP_ENCRYPTION_KEY"
}

prepare_wal_directory() {
  local source_spec="$1"
  local wal_stage_raw="${TEMP_DIR}/wal_raw"
  local wal_stage_ready="${TEMP_DIR}/wal_ready"
  mkdir -p "${wal_stage_raw}" "${wal_stage_ready}"

  if [[ "${source_spec}" == s3://* ]]; then
    echo "Syncing WAL segments from ${source_spec}..."
    s3_sync "${source_spec}" "${wal_stage_raw}"
  elif [ -d "${source_spec}" ]; then
    cp -a "${source_spec}/." "${wal_stage_raw}/"
  else
    echo "Error: WAL source '${source_spec}' does not exist." >&2
    exit 1
  fi

  while IFS= read -r -d '' f; do
    local base
    base="$(basename "${f}")"
    if [[ "${base}" == *.sha256 ]] || [[ "${base}" == *.tmp.* ]]; then
      continue
    fi
    verify_sha256_if_present "${f}"
    if [[ "${base}" == *.gz.enc ]]; then
      local wal_name="${base%.gz.enc}"
      local dec_gz="${TEMP_DIR}/${wal_name}.gz"
      decrypt_if_needed "${f}" "${dec_gz}"
      gzip -dc "${dec_gz}" > "${wal_stage_ready}/${wal_name}"
      rm -f "${dec_gz}"
      chmod 0644 "${wal_stage_ready}/${wal_name}"
    elif [[ "${base}" == *.gz ]]; then
      local wal_name="${base%.gz}"
      gzip -dc "${f}" > "${wal_stage_ready}/${wal_name}"
      chmod 0644 "${wal_stage_ready}/${wal_name}"
    else
      cp "${f}" "${wal_stage_ready}/${base}"
      chmod 0644 "${wal_stage_ready}/${base}"
    fi
  done < <(find "${wal_stage_raw}" -maxdepth 2 -type f -print0)

  echo "${wal_stage_ready}"
}

run_pitr_restore() {
  local started_epoch
  started_epoch="$(date +%s)"

  local bb_spec="${BASEBACKUP_SPEC}"
  if [ -z "${bb_spec}" ]; then
    bb_spec="$(find "${BACKUP_DIR}" -type f \( -name "*.basebackup.tar.gz" -o -name "*.basebackup.tar.gz.enc" \) 2>/dev/null | sort -r | head -n 1 || true)"
    if [ -z "${bb_spec}" ] && [ -n "${BACKUP_S3_BUCKET}" ] && command -v aws >/dev/null 2>&1; then
      local latest_key
      latest_key="$(s3_ls "s3://${BACKUP_S3_BUCKET}/basebackups/" | grep -E '\.basebackup\.tar\.gz(\.enc)?$' | sort | tail -n 1 | awk '{print $4}')"
      if [ -n "${latest_key}" ]; then
        bb_spec="s3://${BACKUP_S3_BUCKET}/${latest_key}"
      fi
    fi
  fi

  if [ -z "${bb_spec}" ]; then
    echo "Error: No physical basebackup (.basebackup.tar.gz[.enc]) found. Pass --basebackup <path>." >&2
    exit 1
  fi

  local bb_local="${bb_spec}"
  if [[ "${bb_spec}" == s3://* ]]; then
    bb_local="${TEMP_DIR}/$(basename "${bb_spec}")"
    echo "Downloading basebackup ${bb_spec}..."
    s3_cp "${bb_spec}" "${bb_local}"
    s3_cp "${bb_spec}.sha256" "${bb_local}.sha256" 2>/dev/null || true
  fi
  if [ ! -f "${bb_local}" ]; then
    echo "Error: Basebackup file not found: ${bb_local}" >&2
    exit 1
  fi

  verify_sha256_if_present "${bb_local}"
  local bb_decrypted="${TEMP_DIR}/basebackup.tar.gz"
  decrypt_if_needed "${bb_local}" "${bb_decrypted}"

  local wal_spec="${WAL_SOURCE_SPEC}"
  if [ -z "${wal_spec}" ] && [ -n "${BACKUP_S3_BUCKET}" ]; then
    wal_spec="s3://${BACKUP_S3_BUCKET}/wal"
  fi
  if [ -z "${wal_spec}" ]; then
    echo "Error: --wal-dir (or BACKUP_S3_BUCKET) is required for PITR WAL replay." >&2
    exit 1
  fi

  local wal_ready_dir
  wal_ready_dir="$(prepare_wal_directory "${wal_spec}")"

  local pgdata_dir="${PITR_OUTPUT_DIR:-${TEMP_DIR}/pitr_pgdata}"
  if [ -n "${PITR_OUTPUT_DIR}" ] && [ -d "${PITR_OUTPUT_DIR}" ] && [ "${FORCE}" != true ]; then
    echo "Error: PITR output directory ${PITR_OUTPUT_DIR} already exists; pass --force to overwrite." >&2
    exit 1
  fi
  rm -rf "${pgdata_dir}"
  mkdir -p "${pgdata_dir}" "${TEMP_DIR}/bb_extract"

  tar -xzf "${bb_decrypted}" -C "${TEMP_DIR}/bb_extract"
  if [ -f "${TEMP_DIR}/bb_extract/base.tar.gz" ]; then
    tar -xzf "${TEMP_DIR}/bb_extract/base.tar.gz" -C "${pgdata_dir}"
  elif [ -f "${TEMP_DIR}/bb_extract/base.tar" ]; then
    tar -xf "${TEMP_DIR}/bb_extract/base.tar" -C "${pgdata_dir}"
  else
    cp -a "${TEMP_DIR}/bb_extract/." "${pgdata_dir}/"
  fi
  if [ -f "${TEMP_DIR}/bb_extract/pg_wal.tar.gz" ]; then
    mkdir -p "${pgdata_dir}/pg_wal"
    tar -xzf "${TEMP_DIR}/bb_extract/pg_wal.tar.gz" -C "${pgdata_dir}/pg_wal"
  fi

  chmod 0700 "${pgdata_dir}"
  touch "${pgdata_dir}/recovery.signal"
  {
    echo "# Appended by Pillar PITR recovery (REL-01)"
    echo "restore_command = 'cp /wal-restore/%f %p'"
    echo "recovery_target_time = '${PITR_TARGET}'"
    echo "recovery_target_action = 'promote'"
  } >> "${pgdata_dir}/postgresql.auto.conf"

  if [ "${VERIFY_ONLY}" != true ]; then
    local elapsed=$(( $(date +%s) - started_epoch ))
    echo "===================================================================="
    echo "PITR PGDATA prepared at: ${pgdata_dir} (${elapsed}s)"
    echo "Target recovery time:    ${PITR_TARGET}"
    echo "Next: mount ${pgdata_dir} as /var/lib/postgresql/data and ${wal_ready_dir} as /wal-restore"
    echo "===================================================================="
    return 0
  fi

  if ! command -v docker >/dev/null 2>&1; then
    echo "Error: Docker is required for --verify-only PITR replay." >&2
    exit 1
  fi

  CONTAINER_NAME="pillar-pitr-verify-$(date +%s)"
  echo "Starting ephemeral PITR verification container (${PG_IMAGE})..."
  docker run -d --name "${CONTAINER_NAME}" \
    -v "${pgdata_dir}:/var/lib/postgresql/data" \
    -v "${wal_ready_dir}:/wal-restore:ro" \
    "${PG_IMAGE}" >/dev/null

  echo "Waiting for WAL replay & promotion..."
  local retries=0
  until docker exec "${CONTAINER_NAME}" pg_isready -U "${POSTGRES_USER}" >/dev/null 2>&1 \
    && [ "$(docker exec "${CONTAINER_NAME}" psql -U "${POSTGRES_USER}" -d postgres -t -A -c 'SELECT NOT pg_is_in_recovery();' 2>/dev/null || echo f)" = "t" ]; do
    retries=$((retries + 1))
    if [ "${retries}" -ge 90 ]; then
      echo "Timed out waiting for PITR recovery & promotion." >&2
      docker logs "${CONTAINER_NAME}" | tail -n 30 >&2 || true
      exit 1
    fi
    sleep 1
  done

  local table_count
  table_count="$(docker exec "${CONTAINER_NAME}" psql -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" -t -A \
    -c "SELECT count(*) FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog', 'information_schema');")"
  local elapsed=$(( $(date +%s) - started_epoch ))

  echo "===================================================================="
  echo "PITR Disaster Recovery Verification PASSED"
  echo "Recovery Target Time: ${PITR_TARGET}"
  echo "Total Restored Tables: ${table_count}"
  echo "Measured RTO:         ${elapsed}s (target <= 1800s)"
  echo "===================================================================="
}

echo "===================================================================="
echo "Pillar SaaS - Database Disaster Recovery & Restoration"
if [ -n "${PITR_TARGET}" ]; then
  echo "Mode:               PITR ($([ "${VERIFY_ONLY}" = true ] && echo 'Ephemeral Verify' || echo 'Staging PGDATA'))"
  echo "PITR Target Time:   ${PITR_TARGET}"
else
  echo "Mode:               $([ "${VERIFY_ONLY}" = true ] && echo 'VERIFICATION ONLY (Ephemeral Container)' || echo 'LIVE RESTORATION')"
  echo "Target DB:          $([ "${VERIFY_ONLY}" = true ] && echo "Ephemeral test container (${PG_IMAGE})" || echo "${POSTGRES_DB} on ${POSTGRES_HOST}:${POSTGRES_PORT}")"
fi
echo "===================================================================="

if [ -n "${PITR_TARGET}" ]; then
  run_pitr_restore
  exit 0
fi

# Step 1: Locate Logical Dump Artifact
RESTORE_ARTIFACT=""
if [ -n "${SPECIFIED_FILE}" ]; then
  if [[ "${SPECIFIED_FILE}" == s3://* ]]; then
    echo "Downloading specified backup from S3: ${SPECIFIED_FILE}..."
    LOCAL_DL="${TEMP_DIR}/$(basename "${SPECIFIED_FILE}")"
    s3_cp "${SPECIFIED_FILE}" "${LOCAL_DL}"
    RESTORE_ARTIFACT="${LOCAL_DL}"
    s3_cp "${SPECIFIED_FILE}.sha256" "${TEMP_DIR}/" 2>/dev/null || true
  else
    if [ ! -f "${SPECIFIED_FILE}" ]; then
      echo "Error: Specified file ${SPECIFIED_FILE} not found." >&2
      exit 1
    fi
    RESTORE_ARTIFACT="${SPECIFIED_FILE}"
  fi
else
  LATEST_LOCAL="$(find "${BACKUP_DIR}" -type f \( -name "*.sql.gz" -o -name "*.sql.gz.enc" \) 2>/dev/null | sort -r | head -n 1 || true)"
  if [ -n "${LATEST_LOCAL}" ] && [ -f "${LATEST_LOCAL}" ]; then
    RESTORE_ARTIFACT="${LATEST_LOCAL}"
    echo "Using latest local backup: ${RESTORE_ARTIFACT}"
  elif [ -n "${BACKUP_S3_BUCKET}" ] && command -v aws >/dev/null 2>&1; then
    echo "Fetching latest snapshot from AWS S3 (s3://${BACKUP_S3_BUCKET}/backups/)..."
    LATEST_S3_KEY="$(s3_ls "s3://${BACKUP_S3_BUCKET}/backups/" | grep -E '\.(sql\.gz|sql\.gz\.enc)$' | sort | tail -n 1 | awk '{print $4}')"
    if [ -n "${LATEST_S3_KEY}" ]; then
      echo "Downloading latest S3 snapshot: ${LATEST_S3_KEY}..."
      s3_cp "s3://${BACKUP_S3_BUCKET}/${LATEST_S3_KEY}" "${TEMP_DIR}/"
      s3_cp "s3://${BACKUP_S3_BUCKET}/${LATEST_S3_KEY}.sha256" "${TEMP_DIR}/" 2>/dev/null || true
      RESTORE_ARTIFACT="${TEMP_DIR}/$(basename "${LATEST_S3_KEY}")"
    else
      echo "Error: No backups found in S3 bucket s3://${BACKUP_S3_BUCKET}." >&2
      exit 1
    fi
  else
    echo "Error: No backup files found in ${BACKUP_DIR} and no S3 bucket configured." >&2
    exit 1
  fi
fi

# Step 2: Verify Checksum if Present
verify_sha256_if_present "${RESTORE_ARTIFACT}"

# Step 3: Decrypt if Encrypted
DECRYPTED_GZ="${TEMP_DIR}/decrypted.sql.gz"
if [[ "${RESTORE_ARTIFACT}" == *.enc ]]; then
  echo "Step 3: Decrypting AES-256 artifact..."
  decrypt_if_needed "${RESTORE_ARTIFACT}" "${DECRYPTED_GZ}"
  echo "Decryption successful."
else
  cp "${RESTORE_ARTIFACT}" "${DECRYPTED_GZ}"
fi

# Step 4: Decompress
echo "Step 4: Decompressing archive..."
PLAIN_SQL="${TEMP_DIR}/restore.sql"
gzip -dc "${DECRYPTED_GZ}" > "${PLAIN_SQL}"
echo "Uncompressed SQL dump: $(du -h "${PLAIN_SQL}" | cut -f1)"

# Step 5: Execute Restoration / Verification
if [ "${VERIFY_ONLY}" = true ]; then
  RESTORE_STARTED_EPOCH="$(date +%s)"
  echo "Step 5: Provisioning ephemeral verification container (${PG_IMAGE})..."
  CONTAINER_NAME="pillar-dr-test-$(date +%s)"

  if ! command -v docker >/dev/null 2>&1; then
    echo "Error: Docker is required for --verify-only mode." >&2
    exit 1
  fi

  docker run -d --name "${CONTAINER_NAME}" \
    -e POSTGRES_PASSWORD=verify_secret \
    -e POSTGRES_DB=pillar_verify \
    "${PG_IMAGE}" >/dev/null

  echo "Waiting for PostgreSQL readiness..."
  until docker exec "${CONTAINER_NAME}" pg_isready -U postgres -d pillar_verify >/dev/null 2>&1; do
    sleep 1
  done

  echo "Restoring SQL dump into ephemeral container..."
  if ! docker exec -i "${CONTAINER_NAME}" psql -v ON_ERROR_STOP=1 -U postgres -d pillar_verify < "${PLAIN_SQL}" > "${TEMP_DIR}/restore.log" 2>&1; then
    echo "Error restoring SQL dump into verification container:" >&2
    tail -n 30 "${TEMP_DIR}/restore.log" >&2 || true
    exit 1
  fi

  TABLE_COUNT="$(docker exec "${CONTAINER_NAME}" psql -U postgres -d pillar_verify -t -A \
    -c "SELECT count(*) FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog', 'information_schema');")"
  RESTORE_ELAPSED="$(( $(date +%s) - RESTORE_STARTED_EPOCH ))"

  echo "===================================================================="
  echo "Disaster Recovery Verification Results"
  echo "Total Restored Tables: ${TABLE_COUNT}"
  echo "Measured RTO:          ${RESTORE_ELAPSED}s (target <= 1800s)"
  if [ "${TABLE_COUNT}" -gt 0 ]; then
    echo "DR Verification PASSED: Database schema and tables restored cleanly."
  else
    echo "Warning: No application tables found in restored snapshot."
  fi
  echo "===================================================================="
else
  if [ "${FORCE}" != true ]; then
    echo "WARNING: You are about to restore data into database: ${POSTGRES_DB} on ${POSTGRES_HOST}:${POSTGRES_PORT}"
    echo "This operation will overwrite or modify existing database tables!"
    read -r -p "Type 'RESTORE' to confirm: " CONFIRMATION
    if [ "${CONFIRMATION}" != "RESTORE" ]; then
      echo "Restoration cancelled by user."
      exit 0
    fi
  fi

  echo "Step 5: Applying SQL dump to target database..."
  if [ -n "${DATABASE_URL:-}" ] && command -v psql >/dev/null 2>&1; then
    psql -v ON_ERROR_STOP=1 "${DATABASE_URL}" < "${PLAIN_SQL}"
  elif command -v psql >/dev/null 2>&1; then
    PGPASSWORD="${POSTGRES_PASSWORD}" psql -v ON_ERROR_STOP=1 \
      -h "${POSTGRES_HOST}" \
      -p "${POSTGRES_PORT}" \
      -U "${POSTGRES_USER}" \
      -d "${POSTGRES_DB}" < "${PLAIN_SQL}"
  elif command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -Eq '^(pillar-db-prod|pillar-db|postgres)$'; then
    TARGET_CONTAINER="$(docker ps --format '{{.Names}}' | grep -E '^(pillar-db-prod|pillar-db|postgres)$' | head -n 1)"
    docker exec -i -e PGPASSWORD="${POSTGRES_PASSWORD}" "${TARGET_CONTAINER}" \
      psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" < "${PLAIN_SQL}"
  else
    echo "Error: Neither psql client nor running Docker container found to execute restore." >&2
    exit 1
  fi

  echo "===================================================================="
  echo "Pillar Database Restored Successfully!"
  echo "===================================================================="
fi
