#!/usr/bin/env bash
# ==============================================================================
# Pillar SaaS - Production Frontend Deployment Script (CloudFront + S3)
# Builds React SPA, syncs assets to S3 with optimal Cache-Control, and invalidates CDN
# ==============================================================================

set -euo pipefail

# Required environment variables
S3_BUCKET="${S3_BUCKET:-pillar-web-spa-prod}"
CLOUDFRONT_DISTRIBUTION_ID="${CLOUDFRONT_DISTRIBUTION_ID:-}"
AWS_REGION="${AWS_REGION:-us-east-1}"
VITE_API_URL="${VITE_API_URL:-https://pillar.divyanshusoni.com}"
SKIP_BUILD="${SKIP_BUILD:-false}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
DIST_DIR="${ROOT_DIR}/apps/web/dist"

if ! command -v aws >/dev/null 2>&1; then
  echo "❌ Error: AWS CLI ('aws') is required for S3 + CloudFront deployment." >&2
  exit 1
fi

echo "===================================================================="
echo "🚀 Starting Pillar React SPA Deployment to AWS S3 + CloudFront"
echo "Target S3 Bucket:        s3://${S3_BUCKET}"
echo "CloudFront Distribution: ${CLOUDFRONT_DISTRIBUTION_ID:-[None specified]}"
echo "API Origin (VITE_API_URL): ${VITE_API_URL}"
echo "Region:                  ${AWS_REGION}"
echo "===================================================================="

# Step 1: Build the React SPA (unless already built by CI)
if [ "${SKIP_BUILD}" = "true" ]; then
  echo "⏭️  Step 1: Skipping @pillar/web build (SKIP_BUILD=true)"
else
  echo "📦 Step 1: Building React SPA via Turborepo..."
  cd "${ROOT_DIR}"
  VITE_API_URL="${VITE_API_URL}" pnpm --filter @pillar/web build
fi

if [ ! -d "${DIST_DIR}" ]; then
  echo "❌ Error: Build directory ${DIST_DIR} not found!"
  exit 1
fi

# Step 2: Sync Immutable Static Assets (Vite hashed bundles: js, css, images, fonts)
# These files have content hashes in their filename and can be cached permanently (1 year)
echo "☁️  Step 2: Syncing hashed static assets to S3 (Cache-Control: 1 year immutable)..."
aws s3 sync "${DIST_DIR}" "s3://${S3_BUCKET}/" \
  --region "${AWS_REGION}" \
  --exclude "*.html" \
  --exclude "sw.js" \
  --exclude "registerSW.js" \
  --exclude "manifest.webmanifest" \
  --cache-control "public, max-age=31536000, immutable" \
  --delete

# Step 3: Sync Entrypoint & Service Worker Files (Cache-Control: no-cache / must-revalidate)
# These files must never be cached with long TTLs so users immediately get updates
echo "📄 Step 3: Syncing index.html, sw.js, and manifest (Cache-Control: no-cache)..."
aws s3 sync "${DIST_DIR}" "s3://${S3_BUCKET}/" \
  --region "${AWS_REGION}" \
  --exclude "*" \
  --include "*.html" \
  --include "sw.js" \
  --include "registerSW.js" \
  --include "manifest.webmanifest" \
  --cache-control "public, max-age=0, must-revalidate"

# Step 4: CloudFront Invalidation
if [ -n "${CLOUDFRONT_DISTRIBUTION_ID}" ]; then
  echo "🔄 Step 4: Invalidating CloudFront cache for entrypoint files..."
  INVALIDATION_PATHS=("/index.html" "/" "/sw.js" "/manifest.webmanifest")
  if [ -f "${DIST_DIR}/registerSW.js" ]; then
    INVALIDATION_PATHS+=("/registerSW.js")
  fi
  INVALIDATION_ID=$(aws cloudfront create-invalidation \
    --distribution-id "${CLOUDFRONT_DISTRIBUTION_ID}" \
    --paths "${INVALIDATION_PATHS[@]}" \
    --query "Invalidation.Id" \
    --output text)
  echo "✅ CloudFront invalidation created: ${INVALIDATION_ID}"
else
  echo "⚠️  Step 4: Skipped CloudFront invalidation (CLOUDFRONT_DISTRIBUTION_ID not set)"
fi

echo "===================================================================="
echo "🎉 Pillar React SPA deployed successfully to S3 + CloudFront!"
echo "===================================================================="
