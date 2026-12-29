#!/usr/bin/env bash
# Match the release helper's git archive, clean installs, builds and readiness probes.
set -euo pipefail
root=$(git rev-parse --show-toplevel)
revision=$(git -C "$root" rev-parse --verify "${1:-HEAD}^{commit}")
stage=$(mktemp -d)
trap 'rm -rf -- "$stage"' EXIT
git -C "$root" archive "$revision" | tar -xf - -C "$stage"
cd "$stage"
printf 'Testing staged revision %.12s\n' "$revision"
# Health and startup must work without production data or credentials.
printf '{}\n' > "$stage/settings.json"
export ISLAMDB_SETTINGS="$stage/settings.json" ISLAMDB_STATE_DIR="$stage/state"
export ISLAMDB_MYSQL_URL="mysql://startup-check@127.0.0.1:1/islamdb"
if [[ -f scripts/build-staged-release.sh ]]; then
  bash scripts/build-staged-release.sh
else
  npm ci --include=dev --no-audit --no-fund
  npm run build
  (cd client && npm ci --include=dev --no-audit --no-fund && npm run build)
fi
node scripts/check-staged-release.mjs 2>&1 | tee readiness.log
# A refused connection can fail fast enough to hide an unwanted catalog lookup.
if grep -Fq '"/reader/book-redirect"' readiness.log; then
  echo "Reader readiness unexpectedly queried the book catalog" >&2
  exit 1
fi

# Reproduce an ESM route-registration failure inside the disposable build.
cat > dist/server/startup-cycle.js <<'JS'
import { requireUser } from "./app.js";
export const routeHandler = requireUser;
JS
cat > dist/server/app.js <<'JS'
import "./startup-cycle.js";
export const requireUser = () => {};
export const app = {};
JS
if node scripts/check-staged-release.mjs >failure.log 2>&1; then
  echo "Staged API with an initialization cycle unexpectedly passed" >&2
  exit 1
fi
grep -F "Cannot access 'requireUser' before initialization" failure.log
echo "Verified that the staged API initialization failure rejects the release."
