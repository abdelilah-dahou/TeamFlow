# Build stage. docker-compose.next.yml also runs the database scripts from it.
FROM node:22-alpine AS builder

WORKDIR /app

COPY package*.json ./
RUN npm ci --legacy-peer-deps

COPY . .
RUN npm run build

# Production stage
FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8001

COPY package*.json ./
RUN npm ci --omit=dev --legacy-peer-deps && npm cache clean --force

# The Prisma client is part of dist; the workflow bundles are read from .nestjs.
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/.nestjs ./.nestjs

# Run as the unprivileged user shipped with the Node image
USER node

EXPOSE 8001

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --start-interval=2s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8001)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/main.js"]
