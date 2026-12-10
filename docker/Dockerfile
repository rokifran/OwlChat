# OwlChat — image produksi multi-stage.
# Build:  docker build -t owlchat -f docker/Dockerfile .
# Stage 1: build frontend (Vite) + compile server (tsc)
# Stage 2: runtime Node 22 slim + Python 3.12 + dependency Python terpasang
#          + uv cache OpenFlowKit pinned (tidak ada unduhan runtime)

# ---------- Stage 1: build ----------
FROM node:22-slim AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY tsconfig*.json vite.config.ts eslint.config.js ./
COPY src ./src
COPY web ./web
RUN pnpm build

# ---------- Stage 2: runtime ----------

FROM python:3.12-slim
# Node 22 side-by-side via NodeSource (GLIBC cocok karena base Debian sama).
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates git sqlite3 \
  && curl -fsSL https://deb.nodesource.com/setup_22.x | bash - \
  && apt-get install -y --no-install-recommends nodejs \
  && rm -rf /var/lib/apt/lists/*

# Dependency Python MCP server (versi terkunci saat build — tidak ada unduhan runtime).
# uv dibake: launcher `uvx` untuk MCP registry (paket di-download saat connect,
# cache hilang saat recreate — MCP manual tetap perlu reinstall, lihat README).
RUN pip install --no-cache-dir mcp==1.30.0 uv pypdf pikepdf python-docx openpyxl httpx reportlab pdf2docx requests

WORKDIR /app
ENV NODE_ENV=production DATA_DIR=/app/data PYTHON_BIN=python3

# Dependensi Node produksi
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN npm install -g pnpm && pnpm install --frozen-lockfile --prod

# Hasil build frontend + server
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server
COPY migrations ./migrations
COPY python ./python

# MCP eksternal TIDAK dibake — di-install manual ke container oleh admin
# (lihat docker/README.md → "External MCP servers"). Pola pin versi agar
# tidak ada unduhan runtime:
#   RUN pip install --no-cache-dir jobspy-mcp==X.Y.Z
#   RUN pip install uv && uv tool install <pkg-mcp>==X.Y.Z
# Command di dashboard lalu memakai binary hasil install.

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD node -e "fetch('http://localhost:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist-server/index.js"]
