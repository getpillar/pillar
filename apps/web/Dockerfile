FROM node:20-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PNPM_HOME/bin:$PATH"
RUN corepack enable pnpm && corepack prepare pnpm@9.15.0 --activate
RUN apk update && apk upgrade --no-cache && apk add --no-cache libc6-compat

FROM base AS builder
WORKDIR /app
COPY . .
RUN npx turbo prune @pillar/web --docker

FROM base AS installer
WORKDIR /app

# Install dependencies (cachable layer)
COPY --from=builder /app/out/json/ .
COPY --from=builder /app/out/pnpm-lock.yaml ./pnpm-lock.yaml
RUN pnpm install --frozen-lockfile

# Copy source code and build
COPY --from=builder /app/out/full/ .
COPY tsconfig.base.json ./
COPY turbo.json ./

ARG VITE_API_URL
ENV VITE_API_URL=${VITE_API_URL}

RUN pnpm turbo run build --filter=@pillar/web

FROM nginx:alpine AS runner

RUN apk update && apk upgrade --no-cache

COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf

COPY --from=installer /app/apps/web/dist /usr/share/nginx/html

RUN chown -R nginx:nginx /usr/share/nginx/html && \
    chown -R nginx:nginx /var/cache/nginx && \
    chown -R nginx:nginx /var/log/nginx && \
    touch /var/run/nginx.pid && \
    chown -R nginx:nginx /var/run/nginx.pid

USER nginx

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider http://localhost:80/ || exit 1

CMD ["nginx", "-g", "daemon off;"]
