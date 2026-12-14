#!/usr/bin/env bash
# Pillar SaaS - Automated Database Backup & S3 Archival Script (REL-01)
# Performs timestamped, compressed, checksummed, and encrypted PostgreSQL
# logical dumps (--mode dump) or physical PITR base backups (--mode basebackup)
# with primary S3 and optional cross-region DR bucket replication.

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

BACKUP_MODE="dump"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --mode)
      BACKUP_MODE="${2:-}"
      shift 2
      ;;
    --basebackup)
      BACKUP_MODE="basebackup"
      shift
      ;;
    --dump)
      BACKUP_MODE="dump"
      shift
      ;;
    --help|-h)
      echo "Usage: $0 [--mode dump|basebackup] [--basebackup] [--dump]"
      echo ""
      echo "Options:"
      echo "  --mode dump        Create logical compressed pg_dump (.sql.gz[.enc]) [default]"
      echo "  --mode basebackup  Create physical PITR pg_basebackup tar (.basebackup.tar.gz[.enc])"
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

if [[ "${BACKUP_MODE}" != "dump" && "${BACKUP_MODE}" != "basebackup" ]]; then
  echo "Invalid backup mode '${BACKUP_MODE}'. Expected 'dump' or 'basebackup'." >&2
  exit 1
fi

# Configuration & Defaults
POSTGRES_HOST="${POSTGRES_HOST:-localhost}"
POSTGRES_PORT="${POSTGRES_PORT:-5432}"
POSTGRES_USER="${POSTGRES_USER:-postgres}"
POSTGRES_DB="${POSTGRES_DB:-pillar}"
POSTGRES_PASSWORD="${POSTGRES_PASSWORD:-}"
BACKUP_DIR="${BACKUP_DIR:-${ROOT_DIR}/backups}"
BACKUP_S3_BUCKET="${BACKUP_S3_BUCKET:-}"
AWS_REGION="${AWS_REGION:-us-east-1}"
AWS_S3_ENDPOINT="${AWS_S3_ENDPOINT:-}"
BACKUP_DR_S3_BUCKET="${BACKUP_DR_S3_BUCKET:-}"
BACKUP_DR_AWS_REGION="${BACKUP_DR_AWS_REGION:-us-west-2}"
BACKUP_ENCRYPTION_KEY="${BACKUP_ENCRYPTION_KEY:-}"
BACKUP_KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"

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

TIMESTAMP="$(date -u +"%Y%m%d_%H%M%S")"
BASE_NAME="pillar_${POSTGRES_DB}_${TIMESTAMP}"
if [ "${BACKUP_MODE}" = "basebackup" ]; then
  ARCHIVE_FILE="${BACKUP_DIR}/${BASE_NAME}.basebackup.tar.gz"
  S3_SUBDIR="basebackups/${TIMESTAMP}"
else
  ARCHIVE_FILE="${BACKUP_DIR}/${BASE_NAME}.sql.gz"
  S3_SUBDIR="backups/${TIMESTAMP}"
fi
FINAL_FILE="${ARCHIVE_FILE}"

mkdir -p "${BACKUP_DIR}"

echo "===================================================================="
echo " Pillar - Production Database Backup Pipeline"
echo "Mode:               ${BACKUP_MODE}"
echo "Database:           ${POSTGRES_DB}"
echo "Host:               ${POSTGRES_HOST}:${POSTGRES_PORT}"
echo "User:               ${POSTGRES_USER}"
echo "Target Directory:   ${BACKUP_DIR}"
echo "S3 Archival Bucket: ${BACKUP_S3_BUCKET:-[Disabled / Local Only]}"
echo "DR S3 Bucket:       ${BACKUP_DR_S3_BUCKET:-[Disabled]}"
echo "Encryption:         $([ -n "${BACKUP_ENCRYPTION_KEY}" ] && echo 'AES-256-CBC (PBKDF2)' || echo 'None (Unencrypted)')"
echo "Timestamp (UTC):    ${TIMESTAMP}"
echo "===================================================================="

run_pg_dump() {
  local target_out="$1"

  if [ -n "${DATABASE_URL:-}" ] && command -v pg_dump >/dev/null 2>&1; then
    echo "Dumping via DATABASE_URL using host pg_dump..."
    pg_dump "${DATABASE_URL}" --no-owner --no-acl --clean --if-exists | gzip -9 > "${target_out}"
  elif command -v pg_dump >/dev/null 2>&1; then
    echo "Dumping via host pg_dump..."
    PGPASSWORD="${POSTGRES_PASSWORD}" pg_dump \
      -h "${POSTGRES_HOST}" \
      -p "${POSTGRES_PORT}" \
      -U "${POSTGRES_USER}" \
      -d "${POSTGRES_DB}" \
      --no-owner \
      --no-acl \
      --clean \
      --if-exists | gzip -9 > "${target_out}"
  elif command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -Eq '^(pillar-db-prod|pillar-db|postgres)$'; then
    CONTAINER_NAME="$(docker ps --format '{{.Names}}' | grep -E '^(pillar-db-prod|pillar-db|postgres)$' | head -n 1)"
    echo "Dumping via Docker container: ${CONTAINER_NAME}..."
    docker exec -e PGPASSWORD="${POSTGRES_PASSWORD}" "${CONTAINER_NAME}" \
      pg_dump -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" --no-owner --no-acl --clean --if-exists | gzip -9 > "${target_out}"
  else
    echo "Error: Neither local pg_dump nor active PostgreSQL docker container found." >&2
    exit 1
  fi
}

run_pg_basebackup() {
  local target_out="$1"
  local bb_tmp_dir
  bb_tmp_dir="$(mktemp -d)"

  if command -v pg_basebackup >/dev/null 2>&1; then
    echo "Creating physical PITR basebackup via host pg_basebackup..."
    PGPASSWORD="${POSTGRES_PASSWORD}" pg_basebackup \
      -h "${POSTGRES_HOST}" \
      -p "${POSTGRES_PORT}" \
      -U "${POSTGRES_USER}" \
      -D "${bb_tmp_dir}" \
      -Ft -z -X fetch -c fast
    # Package base.tar.gz (+ pg_wal.tar.gz if present) into one portable bundle
    tar -czf "${target_out}" -C "${bb_tmp_dir}" .
  elif command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -Eq '^(pillar-db-prod|pillar-db|postgres)$'; then
    CONTAINER_NAME="$(docker ps --format '{{.Names}}' | grep -E '^(pillar-db-prod|pillar-db|postgres)$' | head -n 1)"
    echo "Creating physical PITR basebackup via Docker container: ${CONTAINER_NAME}..."
    docker exec -e PGPASSWORD="${POSTGRES_PASSWORD}" "${CONTAINER_NAME}" \
      bash -lc 'rm -rf /tmp/pillar-bb && mkdir -p /tmp/pillar-bb && pg_basebackup -U "$1" -D /tmp/pillar-bb -Ft -z -X fetch -c fast && tar -cz -C /tmp/pillar-bb . && rm -rf /tmp/pillar-bb' _ "${POSTGRES_USER}" > "${target_out}"
  else
    rm -rf "${bb_tmp_dir}"
    echo "Error: Neither local pg_basebackup nor active PostgreSQL docker container found." >&2
    exit 1
  fi

  rm -rf "${bb_tmp_dir}"
}

upload_to_s3() {
  local local_path="$1"
  local bucket="$2"
  local region="$3"
  local key_prefix="$4"
  local extra_args=()

  if [ -n "${AWS_S3_ENDPOINT}" ]; then
    extra_args+=(--endpoint-url "${AWS_S3_ENDPOINT}")
  fi

  local target="s3://${bucket}/${key_prefix}/$(basename "${local_path}")"
  aws s3 cp "${local_path}" "${target}" \
    --region "${region}" \
    --sse AES256 \
    "${extra_args[@]}"
  echo "Uploaded: ${target}"
}

# Step 1: Execute Backup & Compression
echo "Step 1: Executing ${BACKUP_MODE} backup..."
if [ "${BACKUP_MODE}" = "basebackup" ]; then
  run_pg_basebackup "${ARCHIVE_FILE}"
else
  run_pg_dump "${ARCHIVE_FILE}"
fi

if [ ! -s "${ARCHIVE_FILE}" ]; then
  echo "Error: Backup file ${ARCHIVE_FILE} was created but is empty." >&2
  rm -f "${ARCHIVE_FILE}"
  exit 1
fi

ARCHIVE_SIZE="$(du -h "${ARCHIVE_FILE}" | cut -f1)"
echo "Backup created: ${ARCHIVE_FILE} (${ARCHIVE_SIZE})"

# Step 2: Encrypt Backup if Key Provided
if [ -n "${BACKUP_ENCRYPTION_KEY}" ]; then
  echo "Step 2: Encrypting backup with OpenSSL AES-256-CBC (PBKDF2)..."
  ENCRYPTED_FILE="${ARCHIVE_FILE}.enc"
  export BACKUP_ENCRYPTION_KEY

  openssl enc -aes-256-cbc -salt -pbkdf2 -iter 100000 \
    -in "${ARCHIVE_FILE}" \
    -out "${ENCRYPTED_FILE}" \
    -pass "env:BACKUP_ENCRYPTION_KEY"

  rm -f "${ARCHIVE_FILE}"
  FINAL_FILE="${ENCRYPTED_FILE}"
  ENC_SIZE="$(du -h "${FINAL_FILE}" | cut -f1)"
  echo "Encrypted artifact created: ${FINAL_FILE} (${ENC_SIZE})"
else
  echo "Step 2: Encryption key not provided; skipping AES encryption."
fi

# Step 3: Compute Checksum
echo "Step 3: Generating SHA-256 integrity checksum..."
CHECKSUM_FILE="${FINAL_FILE}.sha256"
if command -v sha256sum >/dev/null 2>&1; then
  sha256sum "${FINAL_FILE}" > "${CHECKSUM_FILE}"
elif command -v shasum >/dev/null 2>&1; then
  shasum -a 256 "${FINAL_FILE}" > "${CHECKSUM_FILE}"
fi
CHECKSUM="$(cut -d' ' -f1 < "${CHECKSUM_FILE}")"
echo "SHA-256 Checksum: ${CHECKSUM}"

# Step 4: Off-Box Sync to S3 (+ Optional Cross-Region DR Replication)
if [ -n "${BACKUP_S3_BUCKET}" ]; then
  echo "Step 4: Uploading artifact to AWS S3 (s3://${BACKUP_S3_BUCKET}/${S3_SUBDIR}/)..."
  if command -v aws >/dev/null 2>&1; then
    upload_to_s3 "${FINAL_FILE}" "${BACKUP_S3_BUCKET}" "${AWS_REGION}" "${S3_SUBDIR}"
    upload_to_s3 "${CHECKSUM_FILE}" "${BACKUP_S3_BUCKET}" "${AWS_REGION}" "${S3_SUBDIR}"

    if [ -n "${BACKUP_DR_S3_BUCKET}" ]; then
      echo "Replicating artifact to cross-region DR bucket s3://${BACKUP_DR_S3_BUCKET} (${BACKUP_DR_AWS_REGION})..."
      upload_to_s3 "${FINAL_FILE}" "${BACKUP_DR_S3_BUCKET}" "${BACKUP_DR_AWS_REGION}" "${S3_SUBDIR}"
      upload_to_s3 "${CHECKSUM_FILE}" "${BACKUP_DR_S3_BUCKET}" "${BACKUP_DR_AWS_REGION}" "${S3_SUBDIR}"
    fi
  else
    echo "Warning: AWS CLI not found on system. Artifact preserved locally at ${FINAL_FILE}."
  fi
else
  echo "Step 4: BACKUP_S3_BUCKET not set; skipping remote S3 archival."
fi

# Step 5: Prune Old Local Backups
if [ "${BACKUP_KEEP_DAYS}" -gt 0 ]; then
  echo "Step 5: Pruning local backups older than ${BACKUP_KEEP_DAYS} days in ${BACKUP_DIR}..."
  find "${BACKUP_DIR}" -type f \( -name "*.sql.gz" -o -name "*.sql.gz.enc" -o -name "*.basebackup.tar.gz" -o -name "*.basebackup.tar.gz.enc" -o -name "*.sha256" \) -mtime +"${BACKUP_KEEP_DAYS}" -exec rm -f {} + 2>/dev/null || true
  echo "Local cleanup completed."
fi

echo "===================================================================="
echo "Pillar Database Backup Completed Successfully!"
echo "Mode:      ${BACKUP_MODE}"
echo "Artifact:  ${FINAL_FILE}"
echo "Checksum:  ${CHECKSUM}"
echo "Timestamp: ${TIMESTAMP}"
echo "===================================================================="
