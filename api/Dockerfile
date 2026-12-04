# API + worker. Two targets:
#   dev  — used by docker-compose (tsx watch, hot reload via `docker compose watch`)
#   prod — the last stage, so it's the default build (Railway): no dev dependencies
FROM node:24-bookworm-slim AS base
WORKDIR /app
COPY package.json package-lock.json ./

FROM base AS dev
ENV NODE_ENV=development
RUN npm ci --no-audit --no-fund
COPY tsconfig.json ./
COPY migrations ./migrations
COPY src ./src
EXPOSE 8787
CMD ["npm", "run", "dev"]

FROM base AS prod
ENV NODE_ENV=production
RUN npm ci --omit=dev --no-audit --no-fund
COPY tsconfig.json ./
COPY migrations ./migrations
COPY src ./src
# Evidence files must live on a persistent volume mounted at /app/evidence (Railway volume).
# Runs as root: Railway mounts volumes owned by root, so a non-root user could not write evidence there.
RUN mkdir -p /app/evidence
EXPOSE 8787
CMD ["npm", "start"]
