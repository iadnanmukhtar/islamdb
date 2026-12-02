import { spawn } from "node:child_process";

import config from "./config.cjs";

if (process.argv.includes("--ports")) {
  console.log(JSON.stringify({ API: config.apiPort, reader: config.readerPort }));
  process.exit(0);
}

const children = new Set();
let stopping = false;

function stop(exitCode) {
  if (stopping) return;
  stopping = true;
  process.exitCode = exitCode;
  for (const child of children) child.kill("SIGTERM");
}

function start(name, entry, cwd, port) {
  const child = spawn(process.execPath, [entry], {
    cwd,
    env: { ...process.env, HOST: config.host, PORT: String(port), ISLAMDB_API_ORIGIN: config.apiOrigin },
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
    console.error(`${name} exited (${signal ?? code}). Stopping both services.`);
    stop(code || 1);
  });
}

process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
start("API", "dist/server/main.js", ".", config.apiPort);
start("Reader", ".output/server/index.mjs", "client", config.readerPort);
