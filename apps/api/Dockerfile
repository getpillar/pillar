FROM node:20-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PNPM_HOME/bin:$PATH"
RUN corepack enable pnpm && corepack prepare pnpm@9.15.0 --activate
RUN apk update && apk upgrade --no-cache && apk add --no-cache libc6-compat openssl

FROM base AS builder
WORKDIR /app
COPY . .
RUN npx turbo prune @pillar/api --docker

FROM base AS installer
WORKDIR /app

# Install dependencies (cachable layer)
COPY --from=builder /app/out/json/ .
COPY --from=builder /app/out/pnpm-lock.yaml ./pnpm-lock.yaml
RUN pnpm install --frozen-lockfile

# Copy source code
COPY --from=builder /app/out/full/ .
COPY tsconfig.base.json ./
COPY turbo.json ./

# Build the project
RUN pnpm db:generate
RUN pnpm turbo run build --filter=@pillar/api

# Optional: prune dev dependencies to reduce image size
RUN pnpm prune --prod
# Regenerate Prisma client after prune since pnpm deletes it
RUN npx prisma@5.22.0 generate --schema=./packages/database/prisma/schema

FROM base AS runner
WORKDIR /app

RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 pillar

# Keep Prisma CLI available offline inside the runner for ECS/EC2 migrate deploy tasks
# and remove unused bundled npm CLI from runtime image (eliminates upstream npm CVEs)
RUN pnpm add -g prisma@5.22.0 && \
    rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx

ENV NODE_ENV=production
ENV PORT=4000
ENV HOST=0.0.0.0

COPY --from=installer --chown=pillar:nodejs /app/node_modules ./node_modules
COPY --from=installer --chown=pillar:nodejs /app/packages ./packages
COPY --from=installer --chown=pillar:nodejs /app/apps/api ./apps/api

USER pillar

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider http://localhost:4000/health || exit 1

CMD ["node", "apps/api/dist/server.js"]