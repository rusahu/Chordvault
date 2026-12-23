# Stage 1: Build frontend
FROM node:26-alpine AS frontend
WORKDIR /app/frontend
COPY frontend/package*.json frontend/.npmrc ./
RUN npm ci
COPY frontend/ ./
COPY shared/ /app/shared/
COPY public/locales/ /app/public/locales/
RUN npm run build

# Stage 2: Build backend native deps
FROM node:26-alpine AS backend
RUN apk add --no-cache python3 make g++
WORKDIR /app
COPY package*.json ./
RUN npm ci --production

# Stage 3: Final
FROM node:26-alpine
RUN apk add --no-cache su-exec
WORKDIR /app
COPY --from=backend /app/node_modules ./node_modules
COPY package.json server.js ./
COPY lib/ ./lib/
COPY shared/ ./shared/
COPY routes/ ./routes/
COPY --from=frontend /app/public ./public
COPY public/locales ./public/locales
COPY scripts/seed-data.mjs ./scripts/seed-data.mjs
COPY scripts/lib/session.mjs ./scripts/lib/session.mjs
COPY entrypoint.sh ./
RUN chmod +x entrypoint.sh && mkdir -p data
EXPOSE 3100
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://localhost:3100/api/auth/config || exit 1
CMD ["sh", "entrypoint.sh"]
