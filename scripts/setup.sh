#!/usr/bin/env bash
# =============================================================================
# Pika-Bot — Automatic First-Run Setup
# Runs before the dev server starts. Safe to re-run (idempotent).
# =============================================================================
set -euo pipefail

BOLD="\033[1m"
GREEN="\033[0;32m"
YELLOW="\033[0;33m"
CYAN="\033[0;36m"
RESET="\033[0m"

log()  { echo -e "${CYAN}${BOLD}[setup]${RESET} $*"; }
ok()   { echo -e "${GREEN}${BOLD}[setup]${RESET} ✅ $*"; }
warn() { echo -e "${YELLOW}${BOLD}[setup]${RESET} ⚠️  $*"; }

# -----------------------------------------------------------------------------
# 1. Install Node dependencies (only if node_modules is absent or incomplete)
# -----------------------------------------------------------------------------
if [ ! -d "node_modules" ] || [ ! -f "node_modules/.package-lock.json" ]; then
  log "node_modules not found — running npm install..."
  npm install --prefer-offline 2>&1
  ok "Dependencies installed."
else
  ok "node_modules already present — skipping npm install."
fi

# -----------------------------------------------------------------------------
# 2. Patch fca library — replace Vietnamese error strings with English
# -----------------------------------------------------------------------------
patch_vi() {
  local file="$1"
  [ -f "$file" ] || return 0
  sed -i \
    's/Lỗi: getThreadInfoGraphQL Có Thể Do Bạn Spam Quá Nhiều, Hãy Thử Lại !/Error: getThreadInfoGraphQL failed — possibly due to rate limiting, please try again!/g;
     s/Lỗi: getUserInfo Có Thể Do Bạn Spam Quá Nhiều !,Hãy Thử Lại !/Error: getUserInfo failed — possibly due to rate limiting, please try again!/g' \
    "$file"
}
patch_vi "node_modules/fca-pika-bot/lib/fca-unofficial/src/api/threads/getThreadInfo.js"
patch_vi "node_modules/fca-pika-bot/lib/fca-unofficial/src/api/users/getUserInfo.js"
patch_vi "node_modules/fca-prince/src/api/threads/getThreadInfo.js"
patch_vi "node_modules/fca-prince/src/api/users/getUserInfo.js"
ok "fca Vietnamese strings patched to English."

# Downgrade repetitive "primary fetch error" from warn→verbose so it doesn't flood the console
# (AggregateError on cloud servers = Facebook rate-limiting fetch; not actionable at warn level)
patch_fetch_warn() {
  local file="$1"
  [ -f "$file" ] || return 0
  sed -i 's/logger(`primary fetch error: ${e?.message || e}`, "warn")/logger(`primary fetch error: ${e?.message || e}`, "verbose")/g' "$file"
}
patch_fetch_warn "node_modules/fca-pika-bot/lib/fca-unofficial/src/api/users/getUserInfo.js"
patch_fetch_warn "node_modules/fca-prince/src/api/users/getUserInfo.js"
ok "fca fetch-error log level patched (warn→verbose)."

# -----------------------------------------------------------------------------
# 3. Auto-generate .env with required secrets if neither .env nor the
#    environment variables are already set (e.g. via Replit Secrets / [userenv])
# -----------------------------------------------------------------------------
NEED_BETTER_AUTH_SECRET=false
NEED_ENCRYPTION_KEY=false

[[ -z "${BETTER_AUTH_SECRET:-}" ]] && NEED_BETTER_AUTH_SECRET=true
[[ -z "${ENCRYPTION_KEY:-}" ]]      && NEED_ENCRYPTION_KEY=true

if $NEED_BETTER_AUTH_SECRET || $NEED_ENCRYPTION_KEY; then
  # Read any existing .env values so we don't overwrite them
  EXISTING_BETTER_AUTH_SECRET=""
  EXISTING_ENCRYPTION_KEY=""
  if [ -f ".env" ]; then
    EXISTING_BETTER_AUTH_SECRET=$(grep -E '^BETTER_AUTH_SECRET=' .env | cut -d= -f2- | tr -d '"' || true)
    EXISTING_ENCRYPTION_KEY=$(grep -E '^ENCRYPTION_KEY=' .env | cut -d= -f2- | tr -d '"' || true)
  fi

  # Generate missing values
  NEW_BETTER_AUTH_SECRET="${EXISTING_BETTER_AUTH_SECRET}"
  NEW_ENCRYPTION_KEY="${EXISTING_ENCRYPTION_KEY}"

  if $NEED_BETTER_AUTH_SECRET && [ -z "$NEW_BETTER_AUTH_SECRET" ]; then
    NEW_BETTER_AUTH_SECRET=$(node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))")
    warn "BETTER_AUTH_SECRET not set — auto-generated a random one."
  fi
  if $NEED_ENCRYPTION_KEY && [ -z "$NEW_ENCRYPTION_KEY" ]; then
    NEW_ENCRYPTION_KEY=$(node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))")
    warn "ENCRYPTION_KEY not set — auto-generated a random one."
  fi

  # Write / update .env (preserves any other lines already in the file)
  touch .env
  # Remove old values so we can rewrite them cleanly
  TMP_ENV=$(grep -vE '^(BETTER_AUTH_SECRET|ENCRYPTION_KEY)=' .env || true)
  {
    echo "$TMP_ENV"
    echo "BETTER_AUTH_SECRET=${NEW_BETTER_AUTH_SECRET}"
    echo "ENCRYPTION_KEY=${NEW_ENCRYPTION_KEY}"
  } > .env

  ok ".env secrets ready."
fi

# -----------------------------------------------------------------------------
# 4. Build the database package (always needed; tsc output is gitignored)
# -----------------------------------------------------------------------------
log "Building database package..."
npm run build:db 2>&1
ok "Database package built."

# -----------------------------------------------------------------------------
# 5. Seed the bot-creator admin account (idempotent — safe to run every boot)
# -----------------------------------------------------------------------------
log "Seeding admin account..."
(cd packages/pika-bot && npx tsx scripts/seed-admin.ts >/dev/null 2>&1) \
  && ok "Admin account ready." \
  || warn "Admin seed failed — run manually: cd packages/pika-bot && npx tsx scripts/seed-admin.ts"

echo ""
echo -e "${GREEN}${BOLD}✅  Setup complete — starting Pika-Bot!${RESET}"
echo ""
