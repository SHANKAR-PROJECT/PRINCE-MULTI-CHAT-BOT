# ── Stage 1: Build the fbchat-bridge-e2ee Go binary ──────────────────────────
FROM golang:1.25 AS go-builder

WORKDIR /build

COPY packages/cat-bot/bridge-e2ee/go.mod packages/cat-bot/bridge-e2ee/go.sum ./
COPY packages/cat-bot/bridge-e2ee/bridge/ ./bridge/
COPY packages/cat-bot/bridge-e2ee/main.go ./

# go.mod has: replace go.mau.fi/mautrix-meta => ./meta
RUN git clone --depth=1 https://github.com/mautrix/meta.git ./meta

RUN go mod download
RUN go build -ldflags="-s -w" -o fbchat-bridge-e2ee .

# ── Stage 2: Build the Node / TypeScript application ─────────────────────────
FROM node:20-slim AS node-builder

WORKDIR /app

COPY package.json package-lock.json* ./
COPY packages/ ./packages/
COPY patches/ ./patches/
COPY scripts/ ./scripts/

RUN npm install --include=dev
RUN npm run build:render

# ── Final stage ───────────────────────────────────────────────────────────────
FROM node:20-slim

WORKDIR /app

COPY --from=node-builder /app /app
COPY --from=go-builder /build/fbchat-bridge-e2ee /app/packages/cat-bot/build/fbchat-bridge-e2ee

RUN chmod +x /app/packages/cat-bot/build/fbchat-bridge-e2ee

EXPOSE 5000

CMD ["npm", "start"]
