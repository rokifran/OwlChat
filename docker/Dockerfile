# OwlChat — image produksi multi-stage.
# Build:  docker build -t owlchat -f docker/Dockerfile .
# Stage 1: build frontend (Vite) + compile server (tsc)
# Stage 2: runtime Node 22 slim + Python 3.12 + dependency Python terpasang
#          + uv cache OpenFlowKit pinned (tidak ada unduhan runtime)

# ---------- Stage 1: build ----------
FROM node:22-slim AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY tsconfig*.json vite.config.ts eslint.config.js ./
COPY src ./src
COPY web ./web
RUN pnpm build

# ---------- Stage 2: runtime ----------
FROM python:3.12-slim AS pydeps
RUN pip install --no-cache-dir mcp==1.30.0 pypdf pikepdf python-docx openpyxl httpx

FROM node:22-slim
# Python side-by-side di image Node (pip dari image python).
COPY --from=pydeps /usr/local /usr/local

WORKDIR /app
ENV NODE_ENV=production DATA_DIR=/app/data

# Dependensi Node produksi
COPY package.json pnpm-lock.yaml ./
RUN corepack enable && pnpm install --frozen-lockfile --prod

# Hasil build frontend + server
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server
COPY migrations ./migrations
COPY python ./python

# Cache uvx untuk MCP eksternal pinned (dibangun saat build, bukan runtime).
# Contoh aktif setelah versi OpenFlowKit tersedia:
#   RUN uv venv /opt/uvx && uv pip install --python /opt/uvx/bin openflowkit==X.Y.Z
# Perintah MCP di dashboard lalu memakai: /opt/uvx/bin/openflowkit (tanpa jaringan).

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD node -e "fetch('http://localhost:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist-server/index.js"]
