#!/usr/bin/env bash
# Deploy the pulled revision in ~/islamdb from any working directory. --check builds without switching.
set -Eeuo pipefail
umask 077
if [[ $# -gt 1 || (${1:-} != "" && ${1:-} != --check) ]]; then
  echo "Usage: deploy-islamdb [--check]" >&2
  exit 2
fi

checkout=$(git -C "$(dirname "$(realpath "${BASH_SOURCE[0]}")")" rev-parse --show-toplevel)
revision=$(git -C "$checkout" rev-parse HEAD)
# Non-interactive SSH shells on Linuxbrew hosts may omit the Node/PM2 bin directory.
[[ ! -d /home/linuxbrew/.linuxbrew/bin ]] || export PATH="/home/linuxbrew/.linuxbrew/bin:$PATH"
pid_of() {
  local pid
  pid=$(pm2 pid "$1")
  [[ $pid =~ ^[1-9][0-9]*$ && -d /proc/$pid ]] || { echo "$1 must be running under PM2" >&2; return 1; }
  echo "$pid"
}
# PM2 retains the launch configuration when an operator stops a service.
# Read only the fields needed here and never print the PM2 environment.
deployment_state() {
  pm2 jlist | node -e '
    const processes = JSON.parse(require("fs").readFileSync(0, "utf8"));
    for (const name of ["islamdb-api", "islamdb-reader"]) {
      const matches = processes.filter(p => p.name === name);
      if (matches.length !== 1) throw Error("Expected one registered " + name);
      const {pm2_env: env, pid} = matches[0];
      if (!["online", "stopped", "errored"].includes(env.status))
        throw Error(name + " is currently " + env.status);
      if (!env.pm_cwd || !env.ISLAMDB_SETTINGS || !/^[0-9]+$/.test(env.PORT))
        throw Error(name + " is missing its release directory, settings path or port");
      console.log([env.pm_cwd, env.ISLAMDB_SETTINGS, env.PORT, env.status, pid, env.ISLAMDB_STATE_DIR || require("path").join(env.HOME, ".islamdb")].join("\t"));
    }'
}
initial_state=$(deployment_state)
{
  IFS=$'\t' read -r api_dir api_settings api_port api_status api_pid api_state_dir
  IFS=$'\t' read -r reader_dir reader_settings reader_port reader_status reader_pid reader_state_dir
} <<< "$initial_state"
active=$(realpath -e "$api_dir")
parent=$(dirname "$active")
[[ $active != "$(realpath "$checkout")" && "$(realpath -e "$reader_dir")" == "$active/client" ]] ||
  { echo "Expected a separate production release with its reader in client/" >&2; exit 1; }
if [[ $api_status == online && $(readlink -e "/proc/$api_pid/cwd") != "$active" ]] ||
   [[ $reader_status == online && $(readlink -e "/proc/$reader_pid/cwd") != "$active/client" ]]; then
  echo "Running processes do not match their configured release directories" >&2
  exit 1
fi
exec 9>"$parent/.islamdb-deploy.lock"
flock -n 9 || { echo "Another deployment is running" >&2; exit 1; }

export ISLAMDB_SETTINGS="$api_settings" ISLAMDB_STATE_DIR="$api_state_dir"
[[ -r $ISLAMDB_SETTINGS && $(realpath "$reader_settings") == "$(realpath "$ISLAMDB_SETTINGS")" && $(realpath "$ISLAMDB_SETTINGS") != "$active/"* ]] ||
  { echo "Expected shared persistent production settings outside the release" >&2; exit 1; }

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
  local mode=${1:-activate}
  if [[ $mode == restore && $api_status != online ]]; then
    pm2 stop islamdb-api || return 1
  else
    pm2 restart islamdb-api || return 1
    wait_for_service islamdb-api "$active" "http://127.0.0.1:$api_port/api/v1/health" || return 1
  fi
  if [[ $mode == restore && $reader_status != online ]]; then
    pm2 stop islamdb-reader || return 1
  else
    pm2 restart islamdb-reader || return 1
    wait_for_service islamdb-reader "$active/client" "http://127.0.0.1:$reader_port/about"
  fi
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
    if ! exchange || ! restart_and_verify restore; then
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

echo "Building IslamDB ${revision:0:12} in a separate release directory."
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
(cd "$stage" && NODE_ENV=production node --input-type=module -e 'await import("./dist/server/app.js"); await import("@open-spaced-repetition/binding"); await import("sharp")')
printf '%s\n' "$revision" > "$stage/DEPLOYED_REVISION"
(cd "$stage/client/.output/public/_build" && find . -type f -print0) > "$stage/DEPLOYED_ASSETS"
if [[ ${1:-} == --check ]]; then echo "Production build verified. No services were restarted."; exit 0; fi

# Keep previous hashed assets available for browsers that loaded the previous HTML.
assets=()
if [[ -f "$active/DEPLOYED_ASSETS" ]]; then assets=(--from0 --files-from="$active/DEPLOYED_ASSETS"); fi
rsync -a --ignore-existing "${assets[@]}" "$active/client/.output/public/_build/" "$stage/client/.output/public/_build/"
[[ $(deployment_state) == "$initial_state" ]] ||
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
