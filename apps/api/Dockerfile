# Stage 1: Base dependencies
FROM node:20-alpine AS base

RUN corepack enable && corepack prepare pnpm@8 --activate

# Install necessary build dependencies and OpenSSL for Prisma
RUN apk add --no-cache libc6-compat openssl

WORKDIR /app

# Stage 2: Install dependencies
FROM base AS deps

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json ./

COPY apps/api/package.json ./apps/api/
COPY packages/database/package.json ./packages/database/
COPY packages/shared/package.json ./packages/shared/
COPY packages/config/package.json ./packages/config/

RUN pnpm install --frozen-lockfile

# Stage 3: Build
FROM base AS builder

WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=deps /app/packages/database/node_modules ./packages/database/node_modules
COPY --from=deps /app/packages/shared/node_modules ./packages/shared/node_modules
COPY --from=deps /app/packages/config/node_modules ./packages/config/node_modules

COPY . .

RUN pnpm db:generate

RUN pnpm turbo run build --filter=@pillar/api

RUN pnpm prune --prod

# Regenerate Prisma client after prune since pnpm deletes it
RUN npx prisma@5.22.0 generate --schema=./packages/database/prisma/schema.prisma

# Stage 4: Production runtime
FROM node:20-alpine AS runner

WORKDIR /app

RUN apk add --no-cache openssl

RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 pillar

ENV NODE_ENV=production
ENV PORT=4000
ENV HOST=0.0.0.0

# Preserve monorepo structure for pnpm symlinks
COPY --from=builder --chown=pillar:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=pillar:nodejs /app/packages ./packages
COPY --from=builder --chown=pillar:nodejs /app/apps/api ./apps/api

USER pillar

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider http://localhost:4000/health || exit 1

# Start the application
CMD ["node", "apps/api/dist/server.js"]