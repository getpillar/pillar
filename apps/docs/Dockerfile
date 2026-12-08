FROM node:20-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PNPM_HOME/bin:$PATH"
RUN corepack enable pnpm && corepack prepare pnpm@9.15.0 --activate
RUN apk update && apk upgrade --no-cache && apk add --no-cache libc6-compat

FROM base AS builder
WORKDIR /app
COPY . .
RUN npx turbo prune docs --docker

FROM base AS installer
WORKDIR /app

COPY --from=builder /app/out/json/ .
COPY --from=builder /app/out/pnpm-lock.yaml ./pnpm-lock.yaml
RUN pnpm install --frozen-lockfile

COPY --from=builder /app/out/full/ .
COPY tsconfig.base.json ./
COPY turbo.json ./

RUN pnpm turbo run build --filter=docs

FROM base AS runner
WORKDIR /app

RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 pillar && \
    rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx

ENV NODE_ENV=production
ENV PORT=3001
ENV HOSTNAME=0.0.0.0

COPY --from=installer --chown=pillar:nodejs /app/node_modules ./node_modules
COPY --from=installer --chown=pillar:nodejs /app/apps/docs ./apps/docs

USER pillar

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=10s --start-period=15s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider http://localhost:3001/ || exit 1

CMD ["pnpm", "--filter", "docs", "start"]

