# ==========================================
# Stage 1: Build Frontend Client (Vite + React)
# ==========================================
FROM node:22-bookworm-slim AS client-builder
WORKDIR /app/client

COPY client/package*.json ./
RUN npm install

COPY client/ ./
RUN npm run build

# ==========================================
# Stage 2: Build Backend Server (TypeScript)
# ==========================================
FROM node:22-bookworm-slim AS server-builder
WORKDIR /app/server

COPY server/package*.json ./
RUN npm install

COPY server/ ./
RUN npm run build

# ==========================================
# Stage 3: Production Runner
# ==========================================
FROM node:22-bookworm-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=5000
ENV SERVE_CLIENT=true

# Copy server package specification and install production dependencies only
COPY server/package*.json ./
RUN npm install --omit=dev

# Copy compiled backend
COPY --from=server-builder /app/server/dist ./dist

# Copy compiled frontend SPA
COPY --from=client-builder /app/client/dist ./client/dist

# Prepare storage directory and permissions for non-root user
RUN mkdir -p /app/storage/temp /app/storage/media && \
    chown -R node:node /app

USER node

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://localhost:5000/api/v1/health').then(r => r.ok ? process.exit(0) : process.exit(1)).catch(() => process.exit(1))"

CMD ["node", "dist/index.js"]
