# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS base

ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

# Native build deps (better-sqlite3), sqlite3 CLI for safe backups, Python venv for PiperTTS
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 python3-venv python3-pip \
    sqlite3 curl ca-certificates \
    build-essential \
  && rm -rf /var/lib/apt/lists/*

# Isolated Python venv with PiperTTS (keeps host OS clean)
RUN python3 -m venv /opt/piper-venv \
  && /opt/piper-venv/bin/pip install --no-cache-dir piper-tts

FROM base AS build
ARG GIT_SHA=local
ARG BUILD_TIME=""
COPY package.json package-lock.json ./
RUN npm ci --legacy-peer-deps

COPY . .
# Provide dummy DATABASE_URL during build so Prisma client generation succeeds without live DB
ENV DATABASE_URL="file:./data/vibelms.db"
ENV NEXT_PUBLIC_GIT_SHA=${GIT_SHA}
ENV NEXT_PUBLIC_BUILD_TIME=${BUILD_TIME}
RUN npx prisma generate && npm run build

FROM base AS runner
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV PYTHON_BIN=/opt/piper-venv/bin/python3
ENV PIPER_MODEL_DIR=/app/data/piper
ENV UPLOAD_DIR=/app/data/uploads
ENV DATABASE_URL="file:/app/data/vibelms.db"

COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY --from=build /app/public ./public
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/prisma.config.ts ./prisma.config.ts
COPY --from=build /app/next.config.ts ./next.config.ts
COPY --from=build /app/src/generated ./src/generated
COPY --from=build /app/src/lib ./src/lib
COPY --from=build /app/scripts ./scripts

RUN mkdir -p /app/data/uploads /app/data/piper /app/backups \
  && chmod +x /app/scripts/*.sh

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS http://127.0.0.1:3000/api/health || exit 1

CMD ["sh", "/app/scripts/docker-entrypoint.sh"]
