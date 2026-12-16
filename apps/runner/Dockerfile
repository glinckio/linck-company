# Agent runner (ADR-0014). Build from this folder: docker build -t empresa-runner .
FROM node:22-slim

# git: clone/commit/push. ca-certificates: HTTPS to GitHub and Anthropic.
RUN apt-get update \
  && apt-get install -y --no-install-recommends git ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# Headless Claude Code CLI. Pin with --build-arg CLAUDE_CODE_VERSION=x.y.z.
ARG CLAUDE_CODE_VERSION=latest
RUN npm install -g "@anthropic-ai/claude-code@${CLAUDE_CODE_VERSION}" \
  && npm cache clean --force

ENV NODE_ENV=production \
  DISABLE_AUTOUPDATER=1 \
  RUNNER_DATA_DIR=/data \
  RUNNER_HOST=0.0.0.0 \
  RUNNER_PORT=8787

WORKDIR /app
# Zero runtime dependencies: Node runs the TypeScript sources directly.
COPY package.json ./
COPY src ./src

RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.RUNNER_PORT||8787)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "src/main.ts"]
