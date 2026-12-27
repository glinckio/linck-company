# Video studio (ADR-0025). Build from this folder: docker build -t linck-studio .
# At run time it has no secrets and no internet: browser and fonts are baked in here.
FROM node:22-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates ffmpeg libnss3 libdbus-1-3 \
    libatk1.0-0 libgbm1 libasound2 libxrandr2 libxkbcommon0 libxfixes3 libxcomposite1 \
    libxdamage1 libatk-bridge2.0-0 libpango-1.0-0 libcairo2 libcups2 \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
RUN mkdir -p /work && chown node:node /app /work
USER node
COPY --chown=node:node package.json ./
RUN npm install --omit=dev --no-audit --no-fund && npx remotion browser ensure

COPY --chown=node:node src ./src
COPY --chown=node:node server ./server
COPY --chown=node:node scripts ./scripts
COPY --chown=node:node public ./public

ENV REMOTION_LOCAL_FONTS=1 \
  STUDIO_HOST=0.0.0.0 \
  STUDIO_PORT=8790 \
  STUDIO_WORK_DIR=/work \
  STUDIO_BUNDLE_DIR=/app/bundle
RUN node scripts/fetch-fonts.ts && npx remotion bundle src/index.ts --out-dir=/app/bundle --log=error

EXPOSE 8790
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8790/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/main.ts"]
