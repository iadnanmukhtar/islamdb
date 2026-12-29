#!/usr/bin/env bash
# Run only inside a fresh release archive. npm ci removes existing dependencies.
set -euo pipefail
if [[ -e node_modules || -e client/node_modules ]]; then
  echo "Expected a clean release directory" >&2
  exit 1
fi

# Both installs link the same packages/quran-review-core. The root install
# prepares it and the API skill resources once, before either build starts.
run_pair() {
  local reader_pid status=0 start=$SECONDS
  (cd client && ISLAMDB_STAGED_SKIP_PREPARE=1 npm "$@") &
  reader_pid=$!
  npm "$@" || status=$?
  # Always join the reader before the caller can clean up a failed stage.
  wait "$reader_pid" || status=$?
  echo "API and reader npm $* finished in $((SECONDS - start))s (status $status)"
  return "$status"
}

ISLAMDB_STAGED_SKIP_PREPARE=0 run_pair ci --install-links=false --include=dev --prefer-offline --no-audit --no-fund
ISLAMDB_STAGED_SKIP_PREPARE=1 run_pair run build
