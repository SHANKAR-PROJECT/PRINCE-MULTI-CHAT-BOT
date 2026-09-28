#!/usr/bin/env bash
set -euo pipefail

echo "==> [1/4] Installing Node dependencies..."
npm install --include=dev

echo "==> [2/4] Building Go E2EE bridge binary..."
mkdir -p packages/pika-bot/build

BRIDGE_DIR="packages/pika-bot/bridge-e2ee"

# go.mod uses: replace go.mau.fi/mautrix-meta => ./meta
# Clone the fork if not already present (fresh Render build has a clean checkout)
if [ ! -d "$BRIDGE_DIR/meta" ]; then
  echo "     Cloning mautrix/meta..."
  git clone --depth=1 https://github.com/mautrix/meta.git "$BRIDGE_DIR/meta"
fi

# The bridge and its local mautrix/meta replacement require Go 1.26.x.
# Do not rely on Go's automatic toolchain download: Render's build environment
# may disable the public checksum database, which makes that fallback fail.
GO_VERSION="1.26.4"
CURRENT_GO_VERSION="$(go version 2>/dev/null | sed -n 's/^go version go\([0-9.]*\).*/\1/p' || true)"
if [[ "$CURRENT_GO_VERSION" != "$GO_VERSION" ]]; then
  echo "     Go ${CURRENT_GO_VERSION:-not found} detected — downloading Go ${GO_VERSION}..."
  rm -rf /tmp/go
  curl -fsSL "https://go.dev/dl/go${GO_VERSION}.linux-amd64.tar.gz" | tar -xz -C /tmp
  export PATH="/tmp/go/bin:$PATH"
fi

echo "     Go version: $(go version)"
(
  cd "$BRIDGE_DIR"
  # Keep module downloads deterministic and prevent another automatic toolchain
  # switch after the explicit Go bootstrap above.
  export GOTOOLCHAIN="local"
  export GOFLAGS="-mod=mod"
  echo "     Running go mod tidy..."
  go mod tidy
  echo "     Building binary..."
  go build -ldflags="-s -w" -o ../build/fbchat-bridge-e2ee .
)
chmod +x packages/pika-bot/build/fbchat-bridge-e2ee
echo "     Binary built: packages/pika-bot/build/fbchat-bridge-e2ee"

echo "==> [3/4] Building TypeScript + frontend..."
npm run build:render

echo "==> [4/4] Build complete."
