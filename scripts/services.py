"""Manage the local API and reader on macOS and Linux."""
import json
import fcntl
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
RUN = ROOT / "var" / "services"
LOG = RUN / "servers.log"
# Include the original foreground launcher and its children so an interrupted
# session can be recovered even if no launcher or PID file survives.
ENTRIES = {
    "launcher": (ROOT, "dist/scripts/start-all.js"),
    "API": (ROOT, "dist/server/main.js"),
    "reader": (ROOT / "client", ".output/server/index.mjs"),
}
PORTS = {}


def output(*args, empty_ok=False):
    result = subprocess.run(args, capture_output=True, text=True)
    if result.returncode and not (empty_ok and result.returncode == 1 and not result.stderr):
        raise RuntimeError(result.stderr.strip() or f"{args[0]} failed")
    return result.stdout


def processes():
    found = {name: set() for name in ENTRIES}
    for line in output("ps", "-axww", "-o", "pid=,args=").splitlines():
        match = re.fullmatch(r"\s*(\d+)\s+(?:/\S*/)?node (.+)", line)
        if not match:
            continue
        pid, entry = match.groups()
        for name, (directory, expected) in ENTRIES.items():
            if name == "reader" and entry == f"-r ../scripts/reader-env.cjs {expected}":
                entry = expected
            if entry not in (expected, str(directory / expected)) and not (name == "launcher" and entry in ("scripts/start-all.mjs", str(ROOT / "scripts/start-all.mjs"))):
                continue
            cwd = output("lsof", "-a", "-p", pid, "-d", "cwd", "-Fn", empty_ok=True)
            if f"n{directory}" in cwd.splitlines():
                found[name].add(int(pid))
    return found


def listeners(port):
    return set(map(int, output("lsof", "-nP", "-t", f"-iTCP:{port}",
                               "-sTCP:LISTEN", empty_ok=True).split()))


def ready(found):
    return len(found["launcher"]) == 1 and all(
        len(found[name]) == 1 and listeners(port) == found[name]
        for name, port in PORTS.items()
    )


def stop():
    deadline = time.monotonic() + 10
    signaled = set()
    while True:
        owned = set.union(*processes().values())
        if not owned:
            print("IslamDB services stopped.", flush=True)
            return
        now = time.monotonic()
        if now > deadline + 5:
            raise RuntimeError(f"Could not stop IslamDB PIDs {sorted(owned)}")
        sig = signal.SIGKILL if now >= deadline else signal.SIGTERM
        for pid in owned:
            if (pid, sig) not in signaled:
                try:
                    os.kill(pid, sig)
                except ProcessLookupError:
                    pass
                signaled.add((pid, sig))
        time.sleep(0.15)


def start():
    found = processes()
    if ready(found):
        launcher = next(iter(found["launcher"]))
        if os.getsid(launcher) == launcher:
            print("IslamDB is already running.")
            return
    for name, port in PORTS.items():
        foreign = listeners(port) - found[name]
        if foreign:
            raise RuntimeError(f"Port {port} is occupied by another process (PIDs {sorted(foreign)}).")
    if any(found.values()):
        stop()
    for args in (["npm", "run", "build"], ["npm", "--prefix", "client", "run", "build"]):
        subprocess.run(args, cwd=ROOT, check=True)
    with LOG.open("ab") as log:
        launcher = subprocess.Popen(["node", "dist/scripts/start-all.js"], cwd=ROOT,
                                    stdin=subprocess.DEVNULL, stdout=log,
                                    stderr=log, start_new_session=True)
    try:
        deadline = time.monotonic() + 30
        while launcher.poll() is None and time.monotonic() < deadline:
            if ready(processes()):
                print(f"IslamDB started. Reader port {PORTS['reader']}\nLog: {LOG}")
                return
            time.sleep(0.2)
        raise RuntimeError(f"IslamDB startup failed. See {LOG}")
    except BaseException:
        stop()
        raise


def main(action):
    RUN.mkdir(parents=True, exist_ok=True)
    # The kernel releases this lock if the calling terminal disappears.
    with (RUN / "lifecycle.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if action in ("stop", "restart"):
            stop()
        if action in ("start", "restart"):
            PORTS.update(json.loads(output("node", "--experimental-strip-types", str(ROOT / "scripts/start-all.ts"), "--ports")))
            start()


if __name__ == "__main__":
    if sys.argv[1:] not in (["start"], ["stop"], ["restart"]):
        sys.exit("Expected start, stop or restart")
    try:
        main(sys.argv[1])
    except (OSError, RuntimeError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
