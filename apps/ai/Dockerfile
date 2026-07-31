# Multi-stage Dockerfile for @pillar/ai
FROM node:20-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable

FROM base AS builder
WORKDIR /app
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
RUN pnpm --filter @pillar/ai build

FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=4100

COPY --from=builder /app/apps/ai/dist ./dist
COPY --from=builder /app/apps/ai/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules

EXPOSE 4100
CMD ["node", "dist/server.js"]
