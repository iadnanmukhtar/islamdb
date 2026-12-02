#!/usr/bin/env bash
# Run from the production Git checkout after pulling. --check builds without switching.
set -Eeuo pipefail
umask 077
if [[ $# -gt 1 || (${1:-} != "" && ${1:-} != --check) ]]; then
  echo "Usage: deploy-islamdb [--check]" >&2
  exit 2
fi

checkout=$(git rev-parse --show-toplevel)
revision=$(git -C "$checkout" rev-parse HEAD)
# Non-interactive SSH shells on Linuxbrew hosts may omit the Node/PM2 bin directory.
[[ ! -d /home/linuxbrew/.linuxbrew/bin ]] || export PATH="/home/linuxbrew/.linuxbrew/bin:$PATH"
pid_of() {
  local pid
  pid=$(pm2 pid "$1")
  [[ $pid =~ ^[1-9][0-9]*$ && -d /proc/$pid ]] || { echo "$1 must be running under PM2" >&2; return 1; }
  echo "$pid"
}
process_env() {
  python3 - "$1" "$2" <<'PY'
from pathlib import Path
import sys
key = sys.argv[2].encode() + b"="
for entry in Path(f"/proc/{int(sys.argv[1])}/environ").read_bytes().split(b"\0"):
    if entry.startswith(key):
        print(entry[len(key):].decode())
        break
PY
}
api_pid=$(pid_of islamdb-api)
reader_pid=$(pid_of islamdb-reader)
active=$(readlink -e "/proc/$api_pid/cwd")
parent=$(dirname "$active")
[[ $active != "$(realpath "$checkout")" && "$(readlink -e "/proc/$reader_pid/cwd")" == "$active/client" ]] ||
  { echo "Expected a separate production release with its reader in client/" >&2; exit 1; }
exec 9>"$parent/.islamdb-deploy.lock"
flock -n 9 || { echo "Another deployment is running" >&2; exit 1; }

export ISLAMDB_SETTINGS
ISLAMDB_SETTINGS=$(process_env "$api_pid" ISLAMDB_SETTINGS)
[[ -r $ISLAMDB_SETTINGS && $(realpath "$ISLAMDB_SETTINGS") != "$active/"* ]] ||
  { echo "Expected persistent production settings outside the release" >&2; exit 1; }
api_port=$(process_env "$api_pid" PORT)
reader_port=$(process_env "$reader_pid" PORT)
[[ $api_port =~ ^[0-9]+$ && $reader_port =~ ^[0-9]+$ ]]

stage=$(mktemp -d "$parent/.islamdb-build.XXXXXXXX")
stage_id=$(stat -c "%d:%i" "$stage")
committed=false
exchange() {
  python3 - "$active" "$stage" <<'PY'
import ctypes, os, sys
libc = ctypes.CDLL(None, use_errno=True)
# RENAME_EXCHANGE keeps the path in the PM2 startup configuration intact.
if libc.renameat2(-100, os.fsencode(sys.argv[1]), -100, os.fsencode(sys.argv[2]), 2):
    raise OSError(ctypes.get_errno(), os.strerror(ctypes.get_errno()))
PY
}
restart_and_verify() {
  pm2 restart islamdb-api || return 1
  wait_for_service islamdb-api "$active" "http://127.0.0.1:$api_port/api/v1/health" || return 1
  pm2 restart islamdb-reader || return 1
  wait_for_service islamdb-reader "$active/client" "http://127.0.0.1:$reader_port/about"
}
wait_for_service() {
  local name=$1 directory=$2 url=$3 pid i
  for i in {1..25}; do
    if pid=$(pid_of "$name") && [[ $(readlink -e "/proc/$pid/cwd") == "$directory" ]]; then
      if [[ $name == islamdb-api ]]; then
        if curl -fsS --max-time 4 "$url" | grep -q '"service":"IslamDB"'; then return 0; fi
      elif curl -fsS --max-time 6 "$url" -o /dev/null; then
        return 0
      fi
    fi
    sleep 1
  done
  echo "$name did not become ready at $url" >&2
  return 1
}
finish() {
  local code=$?
  trap - EXIT
  trap '' INT TERM HUP
  if [[ $committed == false && $(stat -c "%d:%i" "$active") == "$stage_id" ]]; then
    echo "Deployment interrupted or verification failed. Restoring the previous release." >&2
    if ! exchange || ! restart_and_verify; then
      echo "Rollback needs attention. Both release directories were retained: $active and $stage" >&2
      exit 1
    fi
    echo "Previous release restored and verified." >&2
  fi
  # Only discard the candidate we created. Keep the old release after success.
  if [[ -d $stage && $(stat -c "%d:%i" "$stage") == "$stage_id" ]]; then rm -rf -- "$stage"; fi
  exit "$code"
}
trap finish EXIT
trap 'exit 1' HUP INT TERM

echo "Building IslamDB ${revision:0:12} while production continues serving."
git -C "$checkout" archive "$revision" | tar -x -C "$stage"
(
  cd "$stage"
  npm ci --include=dev --no-audit --no-fund
  npm run build
  cd client
  npm ci --include=dev --no-audit --no-fund
  npm run build
)
test -s "$stage/dist/server/main.js"
test -s "$stage/client/.output/server/index.mjs"
# Load the new API with production settings, without starting listeners or background workers.
(cd "$stage" && NODE_ENV=production node --input-type=module -e 'await import("./dist/server/app.js")')
printf '%s\n' "$revision" > "$stage/DEPLOYED_REVISION"
(cd "$stage/client/.output/public/_build" && find . -type f -print0) > "$stage/DEPLOYED_ASSETS"
if [[ ${1:-} == --check ]]; then echo "Production build verified. Live services are still on their original release."; exit 0; fi

# Keep previous hashed assets available for browsers that loaded the previous HTML.
assets=()
if [[ -f "$active/DEPLOYED_ASSETS" ]]; then assets=(--from0 --files-from="$active/DEPLOYED_ASSETS"); fi
rsync -a --ignore-existing "${assets[@]}" "$active/client/.output/public/_build/" "$stage/client/.output/public/_build/"
[[ $(pid_of islamdb-api) == "$api_pid" && $(pid_of islamdb-reader) == "$reader_pid" ]] ||
  { echo "Production processes changed during the build. Run deployment again." >&2; exit 1; }
exchange
restart_and_verify
committed=true
# Retain the original installation, then rotate one backup of script-built releases.
if [[ -f "$stage/DEPLOYED_REVISION" ]]; then
  previous="$parent/.islamdb-previous"
  if [[ -f "$previous/DEPLOYED_REVISION" ]]; then rm -rf -- "$previous"; fi
else
  previous="$parent/.islamdb-before-first-deploy"
fi
if [[ ! -e $previous ]]; then mv -T -- "$stage" "$previous"; else previous=$stage; fi
echo "Previous release retained at $previous"
echo "IslamDB ${revision:0:12} is live. API and reader verified."
