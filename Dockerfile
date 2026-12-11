# syntax=docker/dockerfile:1.7
#
# QG · Quartier Generale — single image: Fastify API + built SPA + SQLite on the /data volume.
# Build:  docker compose build      Run:  docker compose up -d

ARG NODE_VERSION=26
ARG PNPM_VERSION=12.25.1

# ---------------------------------------------------------------------------------------------
# Build stage: install every dependency, compile web + api, then extract production deps only.
# ---------------------------------------------------------------------------------------------
FROM node:${NODE_VERSION}-slim AS build
ARG PNPM_VERSION
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    CI=true
RUN npm install --global --no-fund --no-audit "pnpm@${PNPM_VERSION}"
WORKDIR /repo

# Manifests first: the dependency layer is reused until a package.json or the lockfile changes.
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile

COPY . .
RUN pnpm run build \
 && pnpm deploy --filter @qg/api --prod /out

# ---------------------------------------------------------------------------------------------
# Runtime stage: only what is needed to run, as an unprivileged user.
# ---------------------------------------------------------------------------------------------
FROM node:${NODE_VERSION}-slim AS runtime
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    DATA_DIR=/data \
    WEB_DIST_DIR=/app/web \
    TZ=Europe/Rome \
    # The container gets 512 MB in docker-compose.yml: keep the V8 heap well below it.
    NODE_OPTIONS=--max-old-space-size=256

WORKDIR /app
# Application files stay owned by root (read-only for the app); only /data is writable.
COPY --from=build /out/package.json ./package.json
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /repo/apps/api/dist ./dist
COPY --from=build /repo/apps/web/dist ./web
RUN mkdir -p /data && chown node:node /data

USER node
VOLUME ["/data"]
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "dist/healthcheck.js"]

# main.js handles SIGTERM: finishes in-flight requests and checkpoints the SQLite WAL.
STOPSIGNAL SIGTERM
CMD ["node", "dist/main.js"]
