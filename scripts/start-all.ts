import { spawn, type ChildProcess } from "node:child_process";

import config from "./config.ts";

if (process.argv.includes("--ports")) {
  console.log(
    JSON.stringify({ API: config.apiPort, reader: config.readerPort }),
  );
  process.exit(0);
}

const children = new Set<ChildProcess>();
let stopping = false;

function stop(exitCode: number) {
  if (stopping) return;
  stopping = true;
  process.exitCode = exitCode;
  for (const child of children) child.kill("SIGTERM");
}

function start(name: string, entry: string, cwd: string, port: number) {
  const args = name === "Reader" ? ["-r", "../scripts/reader-env.cjs", entry] : [entry];
  const child = spawn(process.execPath, args, {
    cwd,
    env: {
      ...process.env,
      HOST: config.host,
      PORT: String(port),
      ISLAMDB_STATE_DIR: config.settings.publication.stateDir,
      ISLAMDB_API_ORIGIN: config.apiOrigin,
      ISLAMDB_PUBLIC_ORIGIN: config.settings.publication.publicOrigin || "",
      ISLAMDB_WEBSUB_HUB: config.settings.publication.websubHub || "",
    },
    stdio: "inherit",
  });
  children.add(child);
  child.on("error", (error) => {
    console.error(`${name}: ${error.message}`);
    stop(1);
  });
  child.on("exit", (code, signal) => {
    children.delete(child);
    if (stopping) return;
    console.error(
      `${name} exited (${signal ?? code}). Stopping both services.`,
    );
    stop(code || 1);
  });
}

process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
start("API", "dist/server/main.js", ".", config.apiPort);
start("Reader", ".output/server/index.mjs", "client", config.readerPort);
