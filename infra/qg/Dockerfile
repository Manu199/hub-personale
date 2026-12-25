# syntax=docker/dockerfile:1.7
#
# The same image as ../../Dockerfile, from a build already made on a faster computer (installa.sh):
# a small server only installs the packages, and only when the lockfile changes.
# Build from the repository root: docker build -f infra/qg/Dockerfile -t quartier-generale:latest .

ARG NODE_VERSION=26
ARG PNPM_VERSION=12.25.1

FROM node:${NODE_VERSION}-slim AS packages
ARG PNPM_VERSION
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    CI=true
RUN npm install --global --no-fund --no-audit "pnpm@${PNPM_VERSION}"
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile
RUN pnpm deploy --filter @qg/api --prod /out

FROM node:${NODE_VERSION}-slim AS runtime
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    DATA_DIR=/data \
    WEB_DIST_DIR=/app/web \
    TZ=Europe/Rome \
    NODE_OPTIONS=--max-old-space-size=256
WORKDIR /app
COPY --from=packages /out/package.json ./package.json
COPY --from=packages /out/node_modules ./node_modules
RUN mkdir -p /data && chown node:node /data
COPY apps/api/dist ./dist
COPY apps/web/dist ./web
USER node
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "dist/healthcheck.js"]
STOPSIGNAL SIGTERM
CMD ["node", "dist/main.js"]
