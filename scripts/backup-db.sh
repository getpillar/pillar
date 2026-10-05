#!/usr/bin/env bash
# Pillar SaaS - Automated Database Backup & S3 Archival Script (Track 1.1)
# Performs timestamped, compressed, and encrypted PostgreSQL dumps with S3 sync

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
BACKUP_ENCRYPTION_KEY="${BACKUP_ENCRYPTION_KEY:-}"
BACKUP_KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"

TIMESTAMP="$(date -u +"%Y%m%d_%H%M%S")"
BASE_NAME="pillar_${POSTGRES_DB}_${TIMESTAMP}"
DUMP_FILE="${BACKUP_DIR}/${BASE_NAME}.sql.gz"
FINAL_FILE="${DUMP_FILE}"

mkdir -p "${BACKUP_DIR}"

echo "===================================================================="
echo " Pillar - Production Database Backup Pipeline"
echo "Database:           ${POSTGRES_DB}"
echo "Host:               ${POSTGRES_HOST}:${POSTGRES_PORT}"
echo "User:               ${POSTGRES_USER}"
echo "Target Directory:   ${BACKUP_DIR}"
echo "S3 Archival Bucket: ${BACKUP_S3_BUCKET:-[Disabled / Local Only]}"
echo "Encryption:         $([ -n "${BACKUP_ENCRYPTION_KEY}" ] && echo 'AES-256-CBC (PBKDF2)' || echo 'None (Unencrypted)')"
echo "Timestamp (UTC):    ${TIMESTAMP}"
echo "===================================================================="

# Determine dump mechanism (Host pg_dump vs Docker container)
run_pg_dump() {
  local target_out="$1"

  if [ -n "${DATABASE_URL:-}" ] && command -v pg_dump >/dev/null 2>&1; then
    echo "📦 Dumping via DATABASE_URL using host pg_dump..."
    pg_dump "${DATABASE_URL}" --no-owner --no-acl --clean --if-exists | gzip -9 > "${target_out}"
  elif command -v pg_dump >/dev/null 2>&1; then
    echo "📦 Dumping via host pg_dump..."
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
    echo "📦 Dumping via Docker container: ${CONTAINER_NAME}..."
    docker exec -e PGPASSWORD="${POSTGRES_PASSWORD}" "${CONTAINER_NAME}" \
      pg_dump -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" --no-owner --no-acl --clean --if-exists | gzip -9 > "${target_out}"
  else
    echo "❌ Error: Neither local pg_dump nor active PostgreSQL docker container found."
    echo "Please install PostgreSQL client tools or ensure Docker container 'pillar-db-prod' is running."
    exit 1
  fi
}

# Step 1: Execute Dump & Compression
echo "⏳ Step 1: Executing pg_dump and compressing (gzip)..."
run_pg_dump "${DUMP_FILE}"

if [ ! -s "${DUMP_FILE}" ]; then
  echo "❌ Error: Dump file ${DUMP_FILE} was created but is empty."
  rm -f "${DUMP_FILE}"
  exit 1
fi

DUMP_SIZE="$(du -h "${DUMP_FILE}" | cut -f1)"
echo "✅ Compressed dump created: ${DUMP_FILE} (${DUMP_SIZE})"

# Step 2: Encrypt Dump if Key Provided
if [ -n "${BACKUP_ENCRYPTION_KEY}" ]; then
  echo "🔒 Step 2: Encrypting backup with OpenSSL AES-256-CBC (PBKDF2)..."
  ENCRYPTED_FILE="${DUMP_FILE}.enc"
  
  openssl enc -aes-256-cbc -salt -pbkdf2 -iter 100000 \
    -in "${DUMP_FILE}" \
    -out "${ENCRYPTED_FILE}" \
    -pass pass:"${BACKUP_ENCRYPTION_KEY}"

  # Remove unencrypted gzip archive
  rm -f "${DUMP_FILE}"
  FINAL_FILE="${ENCRYPTED_FILE}"
  ENC_SIZE="$(du -h "${FINAL_FILE}" | cut -f1)"
  echo "✅ Encrypted artifact created: ${FINAL_FILE} (${ENC_SIZE})"
else
  echo "ℹ️  Step 2: Encryption key not provided; skipping AES encryption."
fi

# Step 3: Compute Checksum
echo "🔍 Step 3: Generating SHA-256 integrity checksum..."
CHECKSUM_FILE="${FINAL_FILE}.sha256"
if command -v sha256sum >/dev/null 2>&1; then
  sha256sum "${FINAL_FILE}" > "${CHECKSUM_FILE}"
elif command -v shasum >/dev/null 2>&1; then
  shasum -a 256 "${FINAL_FILE}" > "${CHECKSUM_FILE}"
fi
CHECKSUM="$(cat "${CHECKSUM_FILE}" | cut -d' ' -f1)"
echo "✅ SHA-256 Checksum: ${CHECKSUM}"

# Step 4: Off-Box Sync to S3
if [ -n "${BACKUP_S3_BUCKET}" ]; then
  echo "☁️  Step 4: Uploading artifact to AWS S3 (s3://${BACKUP_S3_BUCKET}/backups/${TIMESTAMP}/)..."
  if command -v aws >/dev/null 2>&1; then
    EXTRA_S3_ARGS=()
    if [ -n "${AWS_S3_ENDPOINT}" ]; then
      EXTRA_S3_ARGS+=(--endpoint-url "${AWS_S3_ENDPOINT}")
    fi

    S3_TARGET="s3://${BACKUP_S3_BUCKET}/backups/${TIMESTAMP}/$(basename "${FINAL_FILE}")"
    S3_CHECKSUM_TARGET="s3://${BACKUP_S3_BUCKET}/backups/${TIMESTAMP}/$(basename "${CHECKSUM_FILE}")"

    aws s3 cp "${FINAL_FILE}" "${S3_TARGET}" \
      --region "${AWS_REGION}" \
      --sse AES256 \
      "${EXTRA_S3_ARGS[@]}"

    aws s3 cp "${CHECKSUM_FILE}" "${S3_CHECKSUM_TARGET}" \
      --region "${AWS_REGION}" \
      --sse AES256 \
      "${EXTRA_S3_ARGS[@]}"

    echo "✅ S3 Upload complete: ${S3_TARGET}"
  else
    echo "⚠️  Warning: AWS CLI not found on system. Artifact preserved locally at ${FINAL_FILE}."
  fi
else
  echo "ℹ️  Step 4: BACKUP_S3_BUCKET not set; skipping remote S3 archival."
fi

# Step 5: Prune Old Local Backups
if [ "${BACKUP_KEEP_DAYS}" -gt 0 ]; then
  echo "🧹 Step 5: Pruning local backups older than ${BACKUP_KEEP_DAYS} days in ${BACKUP_DIR}..."
  find "${BACKUP_DIR}" -type f \( -name "*.sql.gz" -o -name "*.sql.gz.enc" -o -name "*.sha256" \) -mtime +"${BACKUP_KEEP_DAYS}" -exec rm -f {} + 2>/dev/null || true
  echo "✅ Local cleanup completed."
fi

echo "===================================================================="
echo "🎉 Pillar Database Backup Completed Successfully!"
echo "Artifact:  ${FINAL_FILE}"
echo "Checksum:  ${CHECKSUM}"
echo "Timestamp: ${TIMESTAMP}"
echo "===================================================================="
