#!/usr/bin/env bash
# =============================================================================
# Pillar — PostgreSQL WAL Archiving Hook (REL-01)
# =============================================================================
# Invoked by PostgreSQL archive_command:
#   archive_command = '/usr/local/bin/archive-wal.sh %p %f'
#
# Guarantees atomic, idempotent WAL segment persistence to
# /var/lib/postgresql/archive so the WAL shipper never observes partial files.
# =============================================================================

set -euo pipefail

WAL_SOURCE_PATH="${1:-}"
WAL_FILENAME="${2:-}"
ARCHIVE_DIR="${PG_WAL_ARCHIVE_DIR:-/var/lib/postgresql/archive}"

if [[ -z "${WAL_SOURCE_PATH}" || -z "${WAL_FILENAME}" ]]; then
  echo "Usage: archive-wal.sh <wal-source-path> <wal-filename>" >&2
  exit 1
fi

if [[ ! -r "${WAL_SOURCE_PATH}" ]]; then
  echo "[archive-wal] Source WAL segment not readable: ${WAL_SOURCE_PATH}" >&2
  exit 1
fi

mkdir -p "${ARCHIVE_DIR}"

DEST_FILE="${ARCHIVE_DIR}/${WAL_FILENAME}"
TMP_FILE="${DEST_FILE}.tmp.$$"

cleanup() {
  rm -f "${TMP_FILE}"
}
trap cleanup EXIT

# PostgreSQL archive_command contract: if destination already exists, succeed
# only if content is byte-for-byte identical; otherwise fail loudly so Postgres
# retries instead of silently corrupting the WAL timeline.
if [[ -f "${DEST_FILE}" ]]; then
  if cmp -s "${WAL_SOURCE_PATH}" "${DEST_FILE}"; then
    exit 0
  fi
  echo "[archive-wal] Refusing to overwrite existing WAL segment with differing contents: ${DEST_FILE}" >&2
  exit 1
fi

cp "${WAL_SOURCE_PATH}" "${TMP_FILE}"
chmod 0640 "${TMP_FILE}"
if command -v sync >/dev/null 2>&1; then
  sync "${TMP_FILE}" 2>/dev/null || sync
fi
mv -f "${TMP_FILE}" "${DEST_FILE}"
trap - EXIT
