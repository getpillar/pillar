#!/usr/bin/env bash
set -euo pipefail

APP_USER="${POSTGRES_APP_USER:-pillar_app}"
APP_PASSWORD="${POSTGRES_APP_PASSWORD:-$POSTGRES_PASSWORD}"

if ! echo "$APP_USER" | grep -Eq '^[a-z_][a-z0-9_]*$'; then
  echo "Invalid POSTGRES_APP_USER identifier: $APP_USER" >&2
  exit 1
fi

psql -v ON_ERROR_STOP=1 --username "${POSTGRES_USER:-postgres}" --dbname "${POSTGRES_DB:-pillar}" \
  --set=app_user="$APP_USER" \
  --set=app_password="$APP_PASSWORD" <<-'EOSQL'
  SELECT format(
    'CREATE ROLE %I WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD %L',
    :'app_user',
    :'app_password'
  )
  WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'app_user')
  \gexec

  SELECT format(
    'ALTER ROLE %I WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD %L',
    :'app_user',
    :'app_password'
  )
  \gexec
EOSQL
