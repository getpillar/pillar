#!/usr/bin/env bash
# Pillar - Disaster Recovery & Database Restoration Tool (Track 1.1)
# Supports live DR restoration and ephemeral --verify-only container smoke tests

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
TEMP_DIR=""

cleanup() {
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
      SPECIFIED_FILE="$2"
      shift 2
      ;;
    --help|-h)
      echo "Usage: $0 [--verify-only] [--file <path-or-s3-uri>] [--force]"
      echo ""
      echo "Options:"
      echo "  --verify-only   Provisions an isolated ephemeral container to test restore & schema integrity."
      echo "  --file <path>   Path to .sql.gz or .sql.gz.enc file (local path or s3://... URI)."
      echo "  --force, -y     Bypass interactive confirmation when restoring to a real database."
      exit 0
      ;;
    *)
      echo "Unknown flag: $1"
      exit 1
      ;;
  esac
done

BACKUP_DIR="${BACKUP_DIR:-${ROOT_DIR}/backups}"
BACKUP_S3_BUCKET="${BACKUP_S3_BUCKET:-}"
AWS_REGION="${AWS_REGION:-us-east-1}"
BACKUP_ENCRYPTION_KEY="${BACKUP_ENCRYPTION_KEY:-}"
POSTGRES_HOST="${POSTGRES_HOST:-localhost}"
POSTGRES_PORT="${POSTGRES_PORT:-5432}"
POSTGRES_USER="${POSTGRES_USER:-postgres}"
POSTGRES_DB="${POSTGRES_DB:-pillar}"
POSTGRES_PASSWORD="${POSTGRES_PASSWORD:-}"

TEMP_DIR="$(mktemp -d 2>/dev/null || mktemp -d -t 'pillar-restore')"

echo "===================================================================="
echo "🔄 Pillar SaaS - Database Disaster Recovery & Restoration"
echo "Mode:               $([ "${VERIFY_ONLY}" = true ] && echo 'VERIFICATION ONLY (Ephemeral Container)' || echo 'LIVE RESTORATION')"
echo "Target DB:          $([ "${VERIFY_ONLY}" = true ] && echo 'Ephemeral test container' || echo "${POSTGRES_DB} on ${POSTGRES_HOST}:${POSTGRES_PORT}")"
echo "===================================================================="

# Step 1: Locate Artifact
RESTORE_ARTIFACT=""
if [ -n "${SPECIFIED_FILE}" ]; then
  if [[ "${SPECIFIED_FILE}" == s3://* ]]; then
    echo "⬇️  Downloading specified backup from S3: ${SPECIFIED_FILE}..."
    LOCAL_DL="${TEMP_DIR}/$(basename "${SPECIFIED_FILE}")"
    aws s3 cp "${SPECIFIED_FILE}" "${LOCAL_DL}" --region "${AWS_REGION}"
    RESTORE_ARTIFACT="${LOCAL_DL}"
    # Try downloading companion sha256
    aws s3 cp "${SPECIFIED_FILE}.sha256" "${TEMP_DIR}/" --region "${AWS_REGION}" 2>/dev/null || true
  else
    if [ ! -f "${SPECIFIED_FILE}" ]; then
      echo "❌ Error: Specified file ${SPECIFIED_FILE} not found."
      exit 1
    fi
    RESTORE_ARTIFACT="${SPECIFIED_FILE}"
  fi
else
  # Find latest backup in local directory
  LATEST_LOCAL="$(find "${BACKUP_DIR}" -type f \( -name "*.sql.gz" -o -name "*.sql.gz.enc" \) 2>/dev/null | sort -r | head -n 1 || true)"
  if [ -n "${LATEST_LOCAL}" ] && [ -f "${LATEST_LOCAL}" ]; then
    RESTORE_ARTIFACT="${LATEST_LOCAL}"
    echo "📂 Using latest local backup: ${RESTORE_ARTIFACT}"
  elif [ -n "${BACKUP_S3_BUCKET}" ] && command -v aws >/dev/null 2>&1; then
    echo "☁️  Fetching latest snapshot from AWS S3 (s3://${BACKUP_S3_BUCKET}/backups/)..."
    LATEST_S3_KEY="$(aws s3 ls "s3://${BACKUP_S3_BUCKET}/backups/" --recursive --region "${AWS_REGION}" | grep -E '\.(sql\.gz|\.enc)$' | sort | tail -n 1 | awk '{print $4}')"
    if [ -n "${LATEST_S3_KEY}" ]; then
      echo "⬇️  Downloading latest S3 snapshot: ${LATEST_S3_KEY}..."
      aws s3 cp "s3://${BACKUP_S3_BUCKET}/${LATEST_S3_KEY}" "${TEMP_DIR}/" --region "${AWS_REGION}"
      RESTORE_ARTIFACT="${TEMP_DIR}/$(basename "${LATEST_S3_KEY}")"
    else
      echo "❌ Error: No backups found in S3 bucket s3://${BACKUP_S3_BUCKET}."
      exit 1
    fi
  else
    echo "❌ Error: No backup files found in ${BACKUP_DIR} and no S3 bucket configured."
    exit 1
  fi
fi

# Step 2: Verify Checksum if Present
CHECKSUM_FILE="${RESTORE_ARTIFACT}.sha256"
if [ -f "${CHECKSUM_FILE}" ]; then
  echo "🔍 Step 2: Verifying SHA-256 integrity checksum..."
  EXPECTED_SUM="$(cat "${CHECKSUM_FILE}" | cut -d' ' -f1)"
  ACTUAL_SUM=""
  if command -v sha256sum >/dev/null 2>&1; then
    ACTUAL_SUM="$(sha256sum "${RESTORE_ARTIFACT}" | cut -d' ' -f1)"
  elif command -v shasum >/dev/null 2>&1; then
    ACTUAL_SUM="$(shasum -a 256 "${RESTORE_ARTIFACT}" | cut -d' ' -f1)"
  fi
  if [ "${EXPECTED_SUM}" != "${ACTUAL_SUM}" ]; then
    echo "❌ Checksum Mismatch! File may be corrupt or tampered."
    echo "Expected: ${EXPECTED_SUM}"
    echo "Actual:   ${ACTUAL_SUM}"
    exit 1
  fi
  echo "✅ Checksum verified: ${ACTUAL_SUM}"
fi

# Step 3: Decrypt if Encrypted
CURRENT_STAGE_FILE="${RESTORE_ARTIFACT}"
if [[ "${RESTORE_ARTIFACT}" == *.enc ]]; then
  echo "🔓 Step 3: Decrypting AES-256 artifact..."
  if [ -z "${BACKUP_ENCRYPTION_KEY}" ]; then
    echo "❌ Error: Artifact is encrypted (.enc) but BACKUP_ENCRYPTION_KEY is not set."
    exit 1
  fi
  DECRYPTED_GZ="${TEMP_DIR}/decrypted_$(basename "${RESTORE_ARTIFACT}" .enc)"
  openssl enc -d -aes-256-cbc -salt -pbkdf2 -iter 100000 \
    -in "${RESTORE_ARTIFACT}" \
    -out "${DECRYPTED_GZ}" \
    -pass pass:"${BACKUP_ENCRYPTION_KEY}"
  CURRENT_STAGE_FILE="${DECRYPTED_GZ}"
  echo "✅ Decryption successful."
fi

# Step 4: Decompress
echo "📦 Step 4: Decompressing archive..."
PLAIN_SQL="${TEMP_DIR}/restore.sql"
gzip -dc "${CURRENT_STAGE_FILE}" > "${PLAIN_SQL}"
echo "✅ Uncompressed SQL dump: $(du -h "${PLAIN_SQL}" | cut -f1)"

# Step 5: Execute Restoration / Verification
if [ "${VERIFY_ONLY}" = true ]; then
  echo "🧪 Step 5: Provisioning ephemeral verification container..."
  CONTAINER_NAME="pillar-dr-test-$(date +%s)"
  
  if ! command -v docker >/dev/null 2>&1; then
    echo "❌ Error: Docker is required for --verify-only mode."
    exit 1
  fi

  # Start isolated container
  docker run -d --name "${CONTAINER_NAME}" \
    -e POSTGRES_PASSWORD=verify_secret \
    -e POSTGRES_DB=pillar_verify \
    postgres:16-alpine >/dev/null

  # Clean up ephemeral container on finish
  trap 'docker rm -f "${CONTAINER_NAME}" >/dev/null 2>&1 || true; cleanup' EXIT

  echo "⏳ Waiting for PostgreSQL readiness..."
  until docker exec "${CONTAINER_NAME}" pg_isready -U postgres -d pillar_verify >/dev/null 2>&1; do
    sleep 1
  done

  echo "📥 Restoring SQL dump into ephemeral container..."
  docker exec -i "${CONTAINER_NAME}" psql -U postgres -d pillar_verify < "${PLAIN_SQL}" >/dev/null 2>&1

  # Run verification queries
  TABLE_COUNT=$(docker exec "${CONTAINER_NAME}" psql -U postgres -d pillar_verify -t -A \
    -c "SELECT count(*) FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog', 'information_schema');")
  
  echo "===================================================================="
  echo "📊 Disaster Recovery Verification Results"
  echo "Total Restored Tables: ${TABLE_COUNT}"
  if [ "${TABLE_COUNT}" -gt 0 ]; then
    echo "✅ DR Verification PASSED: Database schema and tables restored cleanly."
  else
    echo "⚠️  Warning: No application tables found in restored snapshot."
  fi
  echo "===================================================================="

  # Explicit container cleanup
  docker rm -f "${CONTAINER_NAME}" >/dev/null 2>&1 || true
else
  # Live Target Restoration
  if [ "${FORCE}" != true ]; then
    echo "⚠️  WARNING: You are about to restore data into database: ${POSTGRES_DB} on ${POSTGRES_HOST}:${POSTGRES_PORT}"
    echo "This operation will overwrite or modify existing database tables!"
    read -r -p "Type 'RESTORE' to confirm: " CONFIRMATION
    if [ "${CONFIRMATION}" != "RESTORE" ]; then
      echo "Restoration cancelled by user."
      exit 0
    fi
  fi

  echo "📥 Step 5: Applying SQL dump to target database..."
  if [ -n "${DATABASE_URL:-}" ] && command -v psql >/dev/null 2>&1; then
    psql "${DATABASE_URL}" < "${PLAIN_SQL}"
  elif command -v psql >/dev/null 2>&1; then
    PGPASSWORD="${POSTGRES_PASSWORD}" psql \
      -h "${POSTGRES_HOST}" \
      -p "${POSTGRES_PORT}" \
      -U "${POSTGRES_USER}" \
      -d "${POSTGRES_DB}" < "${PLAIN_SQL}"
  elif command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -Eq '^(pillar-db-prod|pillar-db|postgres)$'; then
    TARGET_CONTAINER="$(docker ps --format '{{.Names}}' | grep -E '^(pillar-db-prod|pillar-db|postgres)$' | head -n 1)"
    docker exec -i -e PGPASSWORD="${POSTGRES_PASSWORD}" "${TARGET_CONTAINER}" \
      psql -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" < "${PLAIN_SQL}"
  else
    echo "❌ Error: Neither psql client nor running Docker container found to execute restore."
    exit 1
  fi

  echo "===================================================================="
  echo "🎉 Pillar Database Restored Successfully!"
  echo "===================================================================="
fi
